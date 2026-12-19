async function request(path, { method = "GET", body, form } = {}) {
  const opts = { method, credentials: "include", headers: {} };
  if (form) opts.body = form;
  else if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch("/api" + path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || "Something went wrong"), { status: res.status, data });
  return data;
}

export const api = {
  me: () => request("/me"),
  login: (body) => request("/login", { method: "POST", body }),
  captchaConfig: () => request("/captcha/config"),
  captcha: () => request("/captcha"),
  registerStart: (form) => request("/register/start", { method: "POST", form }),
  logout: () => request("/logout", { method: "POST" }),

  updateProfile: (body) => request("/profile", { method: "PUT", body }),
  setAvatar: (file) => {
    const form = new FormData();
    form.append("avatar", file);
    return request("/profile/avatar", { method: "POST", form });
  },
  removeAvatar: () => request("/profile/avatar", { method: "DELETE" }),
  changeEmail: (newEmail) => request("/settings/email", { method: "POST", body: { newEmail } }),
  changePassword: (body) => request("/settings/password", { method: "POST", body }),

  users: (search = "") => request("/users?search=" + encodeURIComponent(search)),
  chat: (id) => request(`/chats/${id}`),
  typing: (id) => request(`/chats/${id}/typing`, { method: "POST" }),
  send: (id, form) => request(`/chats/${id}`, { method: "POST", form }),
  editMessage: (id, message) => request(`/messages/${id}`, { method: "PUT", body: { message } }),
  deleteMessage: (id) => request(`/messages/${id}`, { method: "DELETE" }),

  statuses: () => request("/statuses"),
  postStatus: (form) => request("/statuses", { method: "POST", form }),
  viewStatus: (id) => request(`/statuses/${id}/view`, { method: "POST" }),
  viewers: (id) => request(`/statuses/${id}/viewers`),
  deleteStatus: (id) => request(`/statuses/${id}`, { method: "DELETE" }),

  posts: (scope = "all", opts = {}) => request("/posts?" + new URLSearchParams({ scope, ...opts })),
  createPost: (form) => request("/posts", { method: "POST", form }),
  deletePost: (id) => request(`/posts/${id}`, { method: "DELETE" }),
  likePost: (id) => request(`/posts/${id}/like`, { method: "POST" }),
  comments: (id) => request(`/posts/${id}/comments`),
  addComment: (id, content) => request(`/posts/${id}/comments`, { method: "POST", body: { content } }),
  deleteComment: (id) => request(`/comments/${id}`, { method: "DELETE" }),

  people: (tab = "discover", search = "") => request(`/people?tab=${tab}&search=${encodeURIComponent(search)}`),
  follow: (id) => request(`/follow/${id}`, { method: "POST" }),
  unfollow: (id) => request(`/follow/${id}`, { method: "DELETE" }),

  quota: () => request("/quota"),
  deleteOldest: (count) => request("/quota/delete-oldest", { method: "POST", body: { count } }),
  quotaConversations: () => request("/quota/conversations"),
  deleteConversation: (userId) => request(`/quota/conversations/${userId}`, { method: "DELETE" }),
  notices: () => request("/notices"),
  readNotices: () => request("/notices/read", { method: "POST" }),

  activity: () => request("/activity"),
  readActivity: (upTo) => request("/activity/read", { method: "POST", body: { upTo } }),

  pushKey: () => request("/push/key"),
  pushSubscribe: (subscription) => request("/push/subscribe", { method: "POST", body: { subscription } }),
  pushUnsubscribe: (endpoint) => request("/push/unsubscribe", { method: "POST", body: { endpoint } }),

  badges: () => request("/badges"),
  markPostsSeen: () => request("/seen/posts", { method: "POST" }),

  admin: () => request("/admin/tables")
};

export const fileUrl = (p) => (p ? "/" + p.replace(/^\/+/, "") : null);
