/* 辰光 Agent · UI Prototype Interactions
   Plain JavaScript, no build step. */
(function () {
  "use strict";

  var MOCK = window.CHENGUANG_MOCK || {};
  var storageKey = "chenguang.proto.role";

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }
  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function showToast(message) {
    var toast = $("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2600);
  }
  window.showToast = showToast;

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getSavedRole() {
    var saved = null;
    try { saved = window.localStorage.getItem(storageKey); } catch (err) { saved = null; }
    if (saved && MOCK.roles && MOCK.roles[saved]) return saved;
    return null;
  }

  function setSavedRole(roleKey) {
    if (!MOCK.roles || !MOCK.roles[roleKey]) roleKey = "admin";
    try { window.localStorage.setItem(storageKey, roleKey); } catch (err) { /* ignore */ }
    return roleKey;
  }

  function currentRoleKey() {
    var bodyRole = document.body.getAttribute("data-role");
    if (bodyRole && MOCK.roles && MOCK.roles[bodyRole]) return bodyRole;
    var saved = getSavedRole();
    if (saved) return saved;
    return "admin";
  }

  function roleFromUsername(username) {
    var value = (username || "").trim().toLowerCase();
    if (value === "operator" || value === "viewer" || value === "admin") return value;
    return "admin";
  }

  function hasPermission(permission, roleKey) {
    var role = MOCK.roles && MOCK.roles[roleKey];
    if (!role) return true;
    var perms = role.permissions || [];
    if (perms.indexOf("*") !== -1) return true;
    if (perms.indexOf(permission) !== -1) return true;
    var moduleName = permission.split(":")[0];
    return perms.indexOf(moduleName + ":*") !== -1;
  }

  /* ---------- Role switch, permission visibility & route guard ---------- */
  function applyRole(roleKey, notify) {
    if (!MOCK.roles || !MOCK.roles[roleKey]) roleKey = "admin";
    var role = MOCK.roles[roleKey];
    document.body.setAttribute("data-role", roleKey);
    setSavedRole(roleKey);

    $$("[data-permission]").forEach(function (el) {
      var required = el.getAttribute("data-permission");
      if (!required) return;
      el.classList.toggle("is-hidden", !hasPermission(required, roleKey));
    });

    // Hide system nav group if all its children are hidden.
    $$('[data-nav-group="system"]').forEach(function (group) {
      var items = $$(".nav-item", group);
      var visible = items.some(function (item) { return !item.classList.contains("is-hidden"); });
      group.classList.toggle("is-hidden", !visible);
    });

    $$(".js-user-name").forEach(function (el) { el.textContent = role.userName; });
    $$(".js-user-email").forEach(function (el) { el.textContent = role.email; });
    $$(".js-user-role").forEach(function (el) { el.textContent = role.label; });
    $$(".js-user-avatar").forEach(function (el) { el.textContent = role.avatar; });
    $$(".msg-avatar--user").forEach(function (el) { el.textContent = role.avatar; });

    // Profile page dynamic identity
    if ($(".profile-hero")) {
      var nameEl = $(".profile-name");
      var titleEl = $(".profile-title");
      var avatarEl = $(".profile-avatar");
      var chipsEl = $(".profile-chips");
      if (nameEl) nameEl.textContent = role.userName;
      if (titleEl) titleEl.textContent = "@" + (role.username || roleKey) + " · " + role.email;
      if (avatarEl) avatarEl.textContent = role.avatar;
      if (chipsEl) {
        chipsEl.innerHTML =
          '<span class="tag tag--indigo tag--plain">' + role.label + '</span>' +
          '<span class="tag tag--ok tag--plain">' + (roleKey === "admin" ? "超级管理员" : "标准账号") + '</span>' +
          '<span class="tag tag--info tag--plain">' + role.permSummary + '</span>' +
          '<span class="code-chip">user:18</span>';
      }
      $$(".js-profile-scope").forEach(function (el) {
        el.innerHTML = roleKey === "admin" ? '<span class="code-chip">["*"]</span>' : '<span class="code-chip">' + role.permSummary + '</span>';
      });
      $$(".js-profile-union").forEach(function (el) { el.textContent = role.permSummary; });
    }

    var select = $("#role-switcher");
    if (select && select.value !== roleKey) select.value = roleKey;
    if (notify) showToast("原型演示：已切换为「" + role.label + "」视图");

    // Route-level guard for RBAC demo pages
    var required = document.body.getAttribute("data-required-permission");
    if (required && !hasPermission(required, roleKey)) {
      var page = (window.location.pathname.split("/").pop() || "");
      if (page !== "forbidden.html") {
        window.location.replace("forbidden.html");
      }
    }
  }

  function initRoleSwitch() {
    var select = $("#role-switcher");
    if (select) {
      select.addEventListener("change", function () {
        applyRole(select.value, true);
      });
    }
    // Allow ?role=viewer preview link
    try {
      var param = new URLSearchParams(window.location.search).get("role");
      if (param && MOCK.roles && MOCK.roles[param]) setSavedRole(param);
    } catch (err) { /* ignore */ }
    applyRole(currentRoleKey(), false);

    $$("a.side-logout").forEach(function (link) {
      link.addEventListener("click", function () {
        try { window.localStorage.removeItem(storageKey); } catch (err) { /* ignore */ }
      });
    });
  }

  /* ---------- Tabs ---------- */
  function initTabs() {
    $$("[data-tab]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var scope = tab.closest("[data-tabs-scope]") || document;
        var target = tab.getAttribute("data-tab");
        $$(".tab", scope).forEach(function (t) { t.classList.toggle("is-active", t === tab); });
        $$(".tab-panel", scope).forEach(function (panel) {
          panel.classList.toggle("is-active", panel.getAttribute("data-panel") === target);
        });
      });
    });
  }

  /* ---------- Table filter (search + module chips) ---------- */
  function refreshEmptyRow(table) {
    var visible = $$("tbody tr:not([data-empty-row])", table).some(function (row) {
      return !row.classList.contains("is-hidden");
    });
    var emptyRow = $("tr[data-empty-row]", table);
    if (emptyRow) emptyRow.classList.toggle("is-hidden", visible);
  }

  function initTableSearch() {
    $$("[data-table-search]").forEach(function (input) {
      input.addEventListener("input", function () {
        var table = document.getElementById(input.getAttribute("data-table-search"));
        if (!table) return;
        var keyword = input.value.trim().toLowerCase();
        $$("tbody tr", table).forEach(function (row) {
          if (row.hasAttribute("data-empty-row")) return;
          var match = !keyword || row.textContent.toLowerCase().indexOf(keyword) !== -1;
          if (!match) row.classList.add("is-hidden");
          else if (!row.hasAttribute("data-filter-miss")) row.classList.remove("is-hidden");
        });
        refreshEmptyRow(table);
      });
    });
  }

  function initFilterChips() {
    $$("[data-filter-table]").forEach(function (button) {
      button.addEventListener("click", function () {
        var table = document.getElementById(button.getAttribute("data-filter-table"));
        if (!table) return;
        var group = button.closest("[data-filter-group]") || document;
        $$("[data-filter-table]", group).forEach(function (b) { b.classList.toggle("is-active", b === button); });
        var value = button.getAttribute("data-filter-value") || "all";
        $$("tbody tr", table).forEach(function (row) {
          if (row.hasAttribute("data-empty-row")) return;
          var moduleValue = row.getAttribute("data-module");
          var match = value === "all" || !moduleValue || moduleValue === value;
          row.classList.toggle("is-hidden", !match);
          if (moduleValue && !match) row.setAttribute("data-filter-miss", "1");
          else row.removeAttribute("data-filter-miss");
        });
        refreshEmptyRow(table);
      });
    });
  }

  /* ---------- Modals ---------- */
  function updatePermGroupState(group) {
    var items = $$('.perm-item input[type="checkbox"]', group);
    var checked = items.filter(function (cb) { return cb.checked; }).length;
    var toggle = $('[data-group-toggle]', group);
    if (!toggle) return;
    toggle.checked = items.length > 0 && checked === items.length;
    toggle.indeterminate = checked > 0 && checked < items.length;
  }

  function syncPermissionModal(trigger, modalEl) {
    if (!modalEl) return;
    var permsAttr = trigger.getAttribute("data-role-perms") || "";
    var perms = permsAttr.split(",").filter(Boolean);
    var allMode = perms.length === 1 && perms[0] === "*";
    $$('.perm-item input[type="checkbox"]', modalEl).forEach(function (cb) {
      cb.checked = allMode || perms.indexOf(cb.value) !== -1;
    });
    $$("[data-perm-group]", modalEl).forEach(updatePermGroupState);
  }

  function syncUserRoleModal(trigger, modalEl) {
    if (!modalEl) return;
    var rolesAttr = trigger.getAttribute("data-user-roles") || "";
    var roles = rolesAttr.split(",").filter(Boolean);
    $$('input[type="checkbox"][value]', modalEl).forEach(function (cb) {
      cb.checked = roles.indexOf(cb.value) !== -1;
    });
  }

  function closeModal(backdrop) {
    if (backdrop) backdrop.hidden = true;
  }

  function openModal(trigger) {
    var target = document.getElementById(trigger.getAttribute("data-modal-open"));
    if (!target) return;
    var title = trigger.getAttribute("data-modal-title");
    if (title) {
      var titleEl = $(".modal-title", target);
      if (titleEl) titleEl.textContent = title;
    }
    if (target.id === "assign-perm-modal") syncPermissionModal(trigger, target);
    if (target.id === "assign-role-modal") syncUserRoleModal(trigger, target);
    target.hidden = false;
  }

  function initModals() {
    $$("[data-modal-open]").forEach(function (button) {
      button.addEventListener("click", function () { openModal(button); });
    });
    $$("[data-modal-close]").forEach(function (button) {
      button.addEventListener("click", function () {
        closeModal(button.closest(".modal-backdrop"));
      });
    });
    $$(".modal-backdrop").forEach(function (backdrop) {
      backdrop.addEventListener("click", function (event) {
        if (event.target === backdrop) closeModal(backdrop);
      });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        $$(".modal-backdrop").forEach(function (backdrop) { closeModal(backdrop); });
      }
    });
    // Permission group checkbox behaviour
    $$("#assign-perm-modal .perm-group").forEach(function (group) {
      var toggle = $("[data-group-toggle]", group);
      if (toggle) {
        toggle.addEventListener("change", function () {
          $$('.perm-item input[type="checkbox"]', group).forEach(function (cb) { cb.checked = toggle.checked; });
          updatePermGroupState(group);
        });
      }
      $$('.perm-item input[type="checkbox"]', group).forEach(function (cb) {
        cb.addEventListener("change", function () { updatePermGroupState(group); });
      });
    });
  }

  /* ---------- Toast triggers & back action ---------- */
  function initToastTriggers() {
    $$("[data-toast]").forEach(function (el) {
      el.addEventListener("click", function (event) {
        if (el.tagName === "A" && !el.getAttribute("href")) event.preventDefault();
        showToast(el.getAttribute("data-toast"));
      });
    });
    $$('[data-action="back"]').forEach(function (el) {
      el.addEventListener("click", function () {
        if (window.history.length > 1) window.history.back();
        else window.location.href = "dashboard.html";
      });
    });
  }

  /* ---------- Demo forms & login ---------- */
  function initDemoForms() {
    $$("[data-demo-form]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var redirect = form.getAttribute("data-redirect");
        var message = form.getAttribute("data-success") || "原型演示：操作已提交";
        showToast(message);
        if (redirect) window.setTimeout(function () { window.location.href = redirect; }, 350);
      });
    });

    $$("[data-fill-user]").forEach(function (button) {
      button.addEventListener("click", function () {
        var username = button.getAttribute("data-fill-user");
        var userInput = $("#username");
        var passInput = $("#password");
        if (userInput) userInput.value = username;
        if (passInput) passInput.value = button.getAttribute("data-fill-pass") || "123456";
        setSavedRole(roleFromUsername(username));
        showToast("已填入演示账号：" + username);
      });
    });

    var loginForm = $("[data-login-form]");
    if (loginForm) {
      loginForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var usernameInput = $("#username");
        setSavedRole(roleFromUsername(usernameInput ? usernameInput.value : "admin"));
        var button = $("button[type=submit]", loginForm);
        if (button) {
          button.disabled = true;
          button.textContent = "正在验证…";
        }
        window.setTimeout(function () { window.location.href = "dashboard.html"; }, 450);
      });
    }
  }

  /* ---------- Global search & notification demo ---------- */
  function initTopbarTools() {
    $$("[data-global-search]").forEach(function (input) {
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          var value = input.value.trim();
          showToast(value ? "原型演示：全局搜索「" + value + "」" : "请输入搜索关键词");
        }
      });
    });
    $$("[data-notify]").forEach(function (el) {
      el.addEventListener("click", function () {
        var items = (MOCK.notifications || []).slice(0, 3).map(function (n) { return "· " + n.title; }).join("\n");
        showToast(items ? "最新通知：\n" + items : "暂无新通知");
      });
    });
  }

  /* ---------- Assistant chat demo (also used by Agent test page) ---------- */
  function renderInlineMarkdown(text) {
    return text
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function renderMarkdownBody(text) {
    if (!text.trim()) return "";
    var lines = text.split(/\n/);
    var html = "";
    var inList = false;
    lines.forEach(function (line) {
      if (/^\s*[-*]\s+/.test(line)) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + renderInlineMarkdown(line.replace(/^\s*[-*]\s+/, "")) + "</li>";
      } else {
        if (inList) { html += "</ul>"; inList = false; }
        if (line.trim()) html += "<p>" + renderInlineMarkdown(line) + "</p>";
      }
    });
    if (inList) html += "</ul>";
    return html;
  }

  function renderMarkdown(text) {
    var safe = escapeHtml(text);
    var out = "";
    var last = 0;
    var match;
    var re = /```[\w-]*\n?([\s\S]*?)```/g;
    while ((match = re.exec(safe))) {
      out += renderMarkdownBody(safe.slice(last, match.index));
      out += '<pre class="code-panel">' + match[1].replace(/\n$/, "") + "</pre>";
      last = re.lastIndex;
    }
    out += renderMarkdownBody(safe.slice(last));
    return out;
  }

  function initAssistant() {
    var form = $("[data-chat-form]");
    if (!form) return;
    var stream = $("#chat-stream");
    var input = $("#chat-input");
    var sendBtn = $("#chat-send");
    var stopBtn = $("#chat-stop");
    var clearBtn = $("#chat-clear");
    var charCount = $("#chat-count");
    var emptyTemplate = $("#chat-empty-state");
    var noModelBanner = $("#chat-no-model-banner");
    var errorBanner = $("#chat-error-banner");
    var timer = null;
    var typingEl = null;
    var currentState = "default";

    if (!stream) return;

    function scrollToBottom() {
      stream.scrollTop = stream.scrollHeight;
    }

    function roleInfo() {
      var key = currentRoleKey();
      return (MOCK.roles && MOCK.roles[key]) || { avatar: "管", userName: "用户" };
    }

    function appendUserMessage(text) {
      var role = roleInfo();
      var wrap = document.createElement("div");
      wrap.className = "msg msg--user";
      wrap.innerHTML = '<div class="msg-avatar msg-avatar--user"></div><div class="msg-body"><div class="msg-meta"><span></span></div><div class="bubble"></div></div>';
      wrap.querySelector(".msg-avatar--user").textContent = role.avatar;
      wrap.querySelector(".msg-meta span").textContent = role.userName + " · 刚刚";
      wrap.querySelector(".bubble").textContent = text;
      stream.appendChild(wrap);
      scrollToBottom();
    }

    function appendAssistantMessage() {
      var wrap = document.createElement("div");
      wrap.className = "msg";
      wrap.innerHTML = '<div class="msg-avatar msg-avatar--bot">辰</div><div class="msg-body"><div class="msg-meta"><span>辰光智能助手</span><span>·</span><span>DeepSeek-V3</span></div><div class="bubble"></div></div>';
      var bubble = wrap.querySelector(".bubble");
      stream.appendChild(wrap);
      typingEl = bubble;
      scrollToBottom();
      return bubble;
    }

    function finishStreaming() {
      if (timer) { window.clearInterval(timer); timer = null; }
      if (sendBtn) sendBtn.classList.remove("is-hidden");
      if (stopBtn) stopBtn.classList.add("is-hidden");
      typingEl = null;
    }

    function pickReply(text) {
      var replies = (MOCK.assistant && MOCK.assistant.replies) || {};
      if (/知识库|检索|文档/.test(text)) return replies.rag || replies.default;
      if (/费用|成本|花费|省钱/.test(text)) return replies.cost || replies.default;
      return replies.default || "这是原型演示回复。";
    }

    function setChatState(state) {
      currentState = state || "default";
      if (noModelBanner) noModelBanner.classList.toggle("is-hidden", currentState !== "no-model");
      if (errorBanner) errorBanner.classList.toggle("is-hidden", currentState !== "error");
      var disabled = currentState === "no-model";
      if (input) {
        input.disabled = disabled;
        input.placeholder = disabled ? "当前没有可用模型，暂不可输入" : "输入你的问题，Enter 发送，Shift+Enter 换行…";
      }
      if (sendBtn) sendBtn.disabled = disabled;
      $$("[data-chat-state]").forEach(function (btn) {
        btn.classList.toggle("btn-primary", btn.getAttribute("data-chat-state") === currentState);
        btn.classList.toggle("btn-outline", btn.getAttribute("data-chat-state") !== currentState);
      });
    }

    function sendMessage() {
      if (!input) return;
      if (currentState === "no-model") { showToast("当前没有可用模型，请联系管理员配置模型"); return; }
      var text = input.value.trim();
      if (!text) { showToast("请输入你的问题"); return; }
      if (timer) { showToast("请先等待当前回复完成或点击停止生成"); return; }
      setChatState("default");
      appendUserMessage(text);
      input.value = "";
      if (charCount) charCount.textContent = "0/8000";
      var bubble = appendAssistantMessage();
      bubble.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
      if (sendBtn) sendBtn.classList.add("is-hidden");
      if (stopBtn) stopBtn.classList.remove("is-hidden");
      var full = pickReply(text);
      var index = 0;
      timer = window.setInterval(function () {
        index += 3;
        if (index >= full.length) {
          bubble.innerHTML = renderMarkdown(full);
          finishStreaming();
          scrollToBottom();
          return;
        }
        bubble.innerHTML = renderMarkdown(full.slice(0, index));
        scrollToBottom();
      }, 35);
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      sendMessage();
    });

    if (input) {
      input.addEventListener("input", function () {
        if (charCount) charCount.textContent = input.value.length + "/8000";
      });
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          sendMessage();
        }
      });
    }

    if (stopBtn) {
      stopBtn.addEventListener("click", function () {
        if (timer) {
          window.clearInterval(timer);
          timer = null;
          if (typingEl) {
            var current = typingEl.textContent || "";
            typingEl.textContent = current + " …（已停止生成）";
          }
          finishStreaming();
          showToast("已停止生成");
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (timer) finishStreaming();
        if (emptyTemplate) {
          stream.innerHTML = emptyTemplate.innerHTML;
        } else {
          stream.innerHTML = "";
        }
        if (input) { input.value = ""; input.focus(); }
        if (charCount) charCount.textContent = "0/8000";
        setChatState("default");
        showToast("对话已清空");
      });
    }

    $$("[data-suggestion]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!input) return;
        input.value = btn.getAttribute("data-suggestion") || "";
        input.dispatchEvent(new Event("input"));
        input.focus();
      });
    });

    $$("[data-chat-state]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setChatState(btn.getAttribute("data-chat-state"));
      });
    });

    $$("[data-chat-retry]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setChatState("default");
        showToast("原型演示：正在重试上一次请求");
      });
    });

    setChatState("default");
  }

  function initOptionCards() {
    $$("[data-select-card]").forEach(function (card) {
      card.addEventListener("click", function () {
        var group = card.closest("[data-select-group]") || document;
        $$("[data-select-card]", group).forEach(function (c) { c.classList.remove("is-selected"); });
        card.classList.add("is-selected");
      });
    });
  }

  function init() {
    initRoleSwitch();
    initTabs();
    initTableSearch();
    initFilterChips();
    initModals();
    initToastTriggers();
    initDemoForms();
    initTopbarTools();
    initAssistant();
    initOptionCards();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
