const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const port = Number(process.env.PORT || 8787);
const secret = process.env.WEBHOOK_SECRET || '';
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const accessToken = process.env.WHATSAPP_ACCESS_TOKEN || '';
const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';
const processed = new Map();
const webhookEvents = [];
const scheduledMessages = [];
const dataFile = process.env.WHATSAPP_DATA_FILE || path.join(__dirname, 'whatsapp_data.json');
const appSecret = process.env.WHATSAPP_APP_SECRET || '';
const appOrigin = process.env.APP_ORIGIN || '';
let dataStore = {links:{},conversations:{},messages:{},statusUpdates:[],scheduled:[],failures:[]};
try {
  if (fs.existsSync(dataFile)) dataStore = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
} catch (error) {
  console.error('WhatsApp data store could not be loaded:', error.message);
  dataStore = {links:{},conversations:{},messages:{},statusUpdates:[],scheduled:[],failures:[]};
}
function persistStore() {
  fs.writeFileSync(dataFile, JSON.stringify(dataStore, null, 2), 'utf8');
}
function authorizedBackendRequest(request) {
  const supplied = String(request.headers['x-webhook-secret'] || '');
  if (!secret || !supplied || supplied.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(secret));
}
function validMetaSignature(request, body) {
  if (!appSecret) return false;
  const signature = String(request.headers['x-hub-signature-256'] || '');
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(body).digest('hex');
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function json(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    ...(appOrigin ? {'Access-Control-Allow-Origin': appOrigin, 'Vary': 'Origin'} : {}),
    'Access-Control-Allow-Headers': 'Content-Type, X-Webhook-Secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  });
  response.end(JSON.stringify(payload));
}

async function sendWhatsAppMessage(phone, message, attachmentMetadata) {
  if (!phoneNumberId || !accessToken) {
    throw new Error('WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are required');
  }
  const finalMessage=attachmentMetadata?.name
    ? `${message}\n[${attachmentMetadata.kind === 'audio' ? 'Áudio' : 'Anexo'}: ${attachmentMetadata.name}]`
    : message;
  const approvedTemplateName = String(attachmentMetadata?.templateName || '').trim();
  const messageBody = approvedTemplateName
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone,
        type: 'template',
        template: {name: approvedTemplateName, language: {code: 'pt_BR'}}
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone,
        type: 'text',
        text: {preview_url: false, body: finalMessage}
      };
  const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(messageBody)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error?.message || `WhatsApp API HTTP ${response.status}`);
  }
  return {
    provider: 'WhatsApp Business Platform',
    messageId: result.messages?.[0]?.id || '',
    status: 'sent'
  };
}

const server = http.createServer(async (request, response) => {
  if (request.headers.origin && request.headers.origin !== appOrigin) return json(response, 403, {error:'Origin not allowed'});
  if (request.method === 'OPTIONS') return json(response, 204, {});
  if (request.method === 'POST' && request.url === '/whatsapp/link') {
    if (!authorizedBackendRequest(request)) return json(response, 401, {error:'Invalid webhook secret'});
    let body = '';
    for await (const chunk of request) body += chunk;
    try {
      const payload=JSON.parse(body);
      const studentId=String(payload.studentId||'');
      const phone=String(payload.phone||'').replace(/\D/g,'');
      const consent=Boolean(payload.consent);
      if(!studentId||!phone||!consent) return json(response,400,{error:'studentId, phone and consent are required'});
      dataStore.links[phone]={studentId,phone,consent:true,consentAt:payload.consentAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
      persistStore();
      return json(response,200,{linked:true,studentId,phone});
    }catch(error){return json(response,400,{error:'Invalid link JSON'})}
  }
  if (request.method === 'GET' && request.url?.startsWith('/whatsapp/webhook')) {
    const url = new URL(request.url, 'http://localhost');
    if (url.searchParams.get('hub.mode') === 'subscribe' &&
        Boolean(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) &&
      url.searchParams.get('hub.verify_token') === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
      response.writeHead(200, {'Content-Type': 'text/plain'});
      return response.end(url.searchParams.get('hub.challenge') || '');
    }
    return json(response, 403, {error: 'Webhook verification failed'});
  }
  if (request.method === 'GET' && request.url === '/whatsapp/events') {
    if (!authorizedBackendRequest(request)) return json(response, 401, {error:'Invalid webhook secret'});
    return json(response, 200, {events: webhookEvents.slice(-100),messages:dataStore.messages});
  }
  if (request.method === 'POST' && request.url === '/whatsapp/schedule') {
    if (!authorizedBackendRequest(request)) {
      return json(response, 401, {error: 'Invalid webhook secret'});
    }
    let body = '';
    for await (const chunk of request) body += chunk;
    try {
      const payload = JSON.parse(body);
      const phone = String(payload.recipient?.phone || '').replace(/\D/g, '');
      const message = String(payload.message || '').trim();
      const sendAt = String(payload.sendAt || '');
      const idempotencyKey = String(payload.idempotencyKey || '');
      const sendTime = Date.parse(sendAt);
      if (!phone || !message || !idempotencyKey || !Number.isFinite(sendTime)) {
        return json(response, 400, {error: 'recipient.phone, message, sendAt and idempotencyKey are required'});
      }
      if (!scheduledMessages.some(item => item.idempotencyKey === idempotencyKey)) {
        scheduledMessages.push({idempotencyKey, phone, message, sendAt: sendTime, notificationType: String(payload.notificationType || 'Lembrete'), status:'scheduled'});
        dataStore.scheduled.push({idempotencyKey,phone,message,sendAt:new Date(sendTime).toISOString(),notificationType:String(payload.notificationType||'Lembrete'),status:'scheduled'});
        persistStore();
      }
      return json(response, 200, {scheduled: true, idempotencyKey});
    } catch {
      return json(response, 400, {error: 'Invalid schedule JSON'});
    }
  }
  if (request.method === 'POST' && request.url === '/whatsapp/webhook') {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (!validMetaSignature(request, body)) return json(response, 401, {error:'Invalid Meta webhook signature'});
    try {
      const payload = JSON.parse(body);
      for (const entry of payload.entry || []) {
        for (const change of entry.changes || []) {
          const value = change.value || {};
          for (const message of value.messages || []) {
            const phone = String(message.from || '').replace(/\D/g, '');
            const text = message.text?.body || (message.type ? `[${message.type}]` : '');
            const providerMessageId=String(message.id || '');
            const event={
              type: 'message',
              providerMessageId,
              phone,
              text,
              occurredAt: message.timestamp ? new Date(Number(message.timestamp) * 1000).toISOString() : new Date().toISOString()
            };
            const dedupeKey=providerMessageId||`${phone}-${event.occurredAt}-${text}`;
            if(!dataStore.messages[dedupeKey]){
              dataStore.messages[dedupeKey]={...event,direction:'incoming',status:'received',studentId:dataStore.links[phone]?.studentId||''};
              webhookEvents.push(event);
            }
          }
          for (const status of value.statuses || []) {
            const providerMessageId=String(status.id || '');
            const event={
              type: 'status',
              providerMessageId,
              status: String(status.status || ''),
              occurredAt: status.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString()
            };
            webhookEvents.push(event);
            dataStore.statusUpdates.push(event);
          }
        }
      }
      if (webhookEvents.length > 500) webhookEvents.splice(0, webhookEvents.length - 500);
      if (dataStore.statusUpdates.length > 1000) dataStore.statusUpdates=dataStore.statusUpdates.slice(-1000);
      persistStore();
      return json(response, 200, {received: true});
    } catch {
      return json(response, 400, {error: 'Invalid webhook JSON'});
    }
  }
  if (request.url !== '/whatsapp/send' || request.method !== 'POST') {
    return json(response, 404, {error: 'Endpoint not found'});
  }
  if (!authorizedBackendRequest(request)) {
    return json(response, 401, {error: 'Invalid webhook secret'});
  }

  let body = '';
  for await (const chunk of request) body += chunk;
  if (body.length > 100000) return json(response, 413, {error: 'Payload too large'});

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return json(response, 400, {error: 'Invalid JSON'});
  }

  const phone = String(payload.recipient?.phone || '').replace(/\D/g, '');
  const message = String(payload.message || '').trim();
  const idempotencyKey = String(payload.idempotencyKey || '');
  if (!phone || !message || !idempotencyKey) {
    return json(response, 400, {error: 'recipient.phone, message and idempotencyKey are required'});
  }
  if (processed.has(idempotencyKey)) {
    return json(response, 200, processed.get(idempotencyKey));
  }

  const incomingMessages=Object.values(dataStore.messages).filter(item=>item.direction==='incoming'&&item.phone===phone).sort((a,b)=>String(b.occurredAt||'').localeCompare(String(a.occurredAt||'')));
  const lastIncoming=incomingMessages[0];
  const sessionOpen=lastIncoming&&(Date.now()-Date.parse(lastIncoming.occurredAt||''))<=24*60*60*1000;
  const approvedTemplate=String(payload.attachmentMetadata?.templateName||'').trim();
  if(!sessionOpen&&!approvedTemplate){
    dataStore.failures.push({idempotencyKey,studentId:String(payload.recipient?.studentId||''),phone,message,error:'Outside 24-hour messaging window: approved template required',occurredAt:new Date().toISOString()});
    persistStore();
    return json(response,422,{provider:'WhatsApp Business Platform',status:'failed',messageId:'',error:'Outside 24-hour messaging window: approved template required'});
  }

  try {
    const result = await sendWhatsAppMessage(phone, message, payload.attachmentMetadata);
    dataStore.messages[idempotencyKey]={idempotencyKey,providerMessageId:result.messageId,direction:'outgoing',studentId:String(payload.recipient?.studentId||''),phone,message,status:'sent',occurredAt:new Date().toISOString()};
    persistStore();
    processed.set(idempotencyKey, result);
    return json(response, 200, result);
  } catch (error) {
    return json(response, 502, {provider: 'WhatsApp Business Platform', status: 'failed', messageId: '', error: error.message});
  }
});

setInterval(async () => {
  const now = Date.now();
  for (const scheduled of scheduledMessages.filter(item => item.status === 'scheduled' && item.sendAt <= now)) {
    scheduled.status = 'sending';
    try {
      const result = await sendWhatsAppMessage(scheduled.phone, scheduled.message, null);
      scheduled.status = 'sent';
      scheduled.providerMessageId = result.messageId || '';
      scheduled.sentAt = new Date().toISOString();
    } catch (error) {
      scheduled.status = 'failed';
      scheduled.error = error.message;
      scheduled.attempts = (scheduled.attempts || 0) + 1;
      if (scheduled.attempts < 3) scheduled.status = 'scheduled';
      scheduled.sendAt = now + 5 * 60 * 1000;
    }
  }
},30000);

server.listen(port, () => {
  console.log(`WhatsApp backend listening on port ${port}`);
});
