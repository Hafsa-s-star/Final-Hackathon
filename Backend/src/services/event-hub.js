const accountStreams = new Map();
const adminStreams = new Set();
const responseSubscriptions = new WeakMap();

function writeEvent(response, event, data) {
  if (response.destroyed || response.writableEnded) return false;
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  return true;
}

function addStream(map, key, response) {
  let streams = map.get(key);
  if (!streams) {
    streams = new Set();
    map.set(key, streams);
  }
  streams.add(response);
}

function removeStream(map, key, response) {
  const streams = map.get(key);
  if (!streams) return;
  streams.delete(response);
  if (streams.size === 0) map.delete(key);
}

export function subscribeRealtimeClient(user, response) {
  const accountId = String(user._id);
  addStream(accountStreams, accountId, response);
  if (user.role === "admin") adminStreams.add(response);

  const unsubscribe = () => {
    removeStream(accountStreams, accountId, response);
    adminStreams.delete(response);
    responseSubscriptions.delete(response);
  };
  responseSubscriptions.set(response, unsubscribe);
  return unsubscribe;
}

export function publishToAccount(accountId, event, data) {
  const streams = accountStreams.get(String(accountId));
  if (!streams) return;
  for (const response of streams) {
    if (!writeEvent(response, event, data)) responseSubscriptions.get(response)?.();
  }
}

export function publishToAdmins(event, data) {
  for (const response of adminStreams) {
    if (!writeEvent(response, event, data)) responseSubscriptions.get(response)?.();
  }
}
