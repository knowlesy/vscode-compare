import * as log from "./log";
import { request, endpoint, parse } from "./http";
import { HttpError } from "./errors";

export async function fetchUser(id: string) {
  const url = endpoint("user", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 8000,
    retries: 5,
  });
  if (!res.ok) {
    log.error("fetchUser failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function fetchTeam(id: string) {
  const url = endpoint("team", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("fetchTeam failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function fetchOrders(id: string) {
  const url = endpoint("orders", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("fetchOrders failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function fetchInvoice(id: string) {
  const url = endpoint("invoice", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("fetchInvoice failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function saveUser(id: string) {
  const url = endpoint("user", id);
  const res = await request(url, {
    method: "PUT",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("saveUser failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function saveTeam(id: string) {
  const url = endpoint("team", id);
  const res = await request(url, {
    method: "PUT",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("saveTeam failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function saveOrder(id: string) {
  const url = endpoint("order", id);
  const res = await request(url, {
    method: "PUT",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("saveOrder failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function saveInvoice(id: string) {
  const url = endpoint("invoice", id);
  const res = await request(url, {
    method: "PUT",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.report("saveInvoice failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function deleteUser(id: string) {
  const url = endpoint("user", id);
  const res = await request(url, {
    method: "DELETE",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("deleteUser failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function deleteOrder(id: string) {
  const url = endpoint("order", id);
  const res = await request(url, {
    method: "DELETE",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("deleteOrder failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function listUsers(id: string) {
  const url = endpoint("users", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("listUsers failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function listOrders(id: string) {
  const url = endpoint("orders", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("listOrders failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function searchUsers(id: string) {
  const url = endpoint("users", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("searchUsers failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function searchOrders(id: string) {
  const url = endpoint("orders", id);
  const res = await request(url, {
    method: "POST",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("searchOrders failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}

export async function exportOrders(id: string) {
  const url = endpoint("orders", id);
  const res = await request(url, {
    method: "GET",
    timeoutMs: 3000,
    retries: 3,
  });
  if (!res.ok) {
    log.error("exportOrders failed", res.status);
    throw new HttpError(res.status);
  }
  return parse(res);
}
