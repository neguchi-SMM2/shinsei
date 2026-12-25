(function () {
  "use strict";

  var API = (window.APPLY_CONFIG && window.APPLY_CONFIG.apiBase || "").replace(/\/$/, "");
  var TOKEN_KEY = "apply_token";
  var COURSE_ID = /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/i;
  var STATUS = {
    pending: "未審査",
    reviewing: "審査中",
    approved: "審査終了（承認）",
    rejected: "審査終了（却下）"
  };

  function $(id) { return document.getElementById(id); }
  var views = ["login", "home", "notice", "form"];

  function show(name) {
    views.forEach(function (v) { $("view-" + v).hidden = (v !== name); });
    window.scrollTo(0, 0);
  }

  // ── 保存しているログイン情報 ──
  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(TOKEN_KEY));
      if (s && s.token && s.expiresAt > Date.now()) return s;
    } catch (e) {}
    return null;
  }
  function saveSession(s) { try { localStorage.setItem(TOKEN_KEY, JSON.stringify(s)); } catch (e) {} }
  function clearSession() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  var session = loadSession();

  // ── サーバーとの通信 ──
  function request(method, path, body) {
    var headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (session) headers["Authorization"] = "Bearer " + session.token;
    return fetch(API + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data };
      });
    }, function () {
      return { status: 0, data: { error: "サーバーに接続できませんでした。時間をおいてやり直してください" } };
    });
  }

  function errorText(r) { return (r.data && r.data.error) || "エラーが発生しました"; }

  function toLogin(message) {
    session = null;
    clearSession();
    $("who").hidden = true;
    $("login-error").textContent = message || "";
    $("login-password").value = "";
    show("login");
  }

  // ── ログイン ──
  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button");
    btn.disabled = true;
    $("login-error").textContent = "";
    request("POST", "/apply-api/login", {
      author: $("login-author").value.trim(),
      password: $("login-password").value
    }).then(function (r) {
      btn.disabled = false;
      if (r.status !== 200 || !r.data.ok) { $("login-error").textContent = errorText(r); return; }
      session = { token: r.data.token, author: r.data.author, expiresAt: r.data.expiresAt };
      saveSession(session);
      $("login-password").value = "";
      openHome("");
    });
  });

  $("logout").addEventListener("click", function () {
    request("POST", "/apply-api/logout", {}).then(function () { toLogin(""); });
  });

  // ── ホーム ──
  function fmt(sec) {
    var d = new Date(sec * 1000);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "/" + p(d.getMonth() + 1) + "/" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function setMessage(text) {
    $("home-message").textContent = text || "";
    $("home-message").hidden = !text;
  }

  function openHome(message) {
    $("who").hidden = false;
    $("who-name").textContent = session.author;
    setMessage(message);
    show("home");
    loadList();
  }

  // 申請の一覧と、今日申請できるかをサーバーから読み込む（再読み込みボタンからも呼ぶ）
  function loadList() {
    var btn = $("reload");
    btn.disabled = true;
    $("list-updated").textContent = "読み込み中...";
    return request("GET", "/apply-api/applications").then(function (r) {
      btn.disabled = false;
      if (r.status === 401) { toLogin(errorText(r)); return; }
      if (r.status !== 200 || !r.data.ok) { $("list-updated").textContent = errorText(r); return; }
      renderList(r.data.applications);
      $("go-notice").disabled = r.data.appliedToday;
      $("home-limit").textContent = r.data.appliedToday ? "今日はすでに申請しています。申請できるのは1日1コースです。" : "";
      var n = new Date(), p = function (v) { return (v < 10 ? "0" : "") + v; };
      $("list-updated").textContent = "最終更新 " + p(n.getHours()) + ":" + p(n.getMinutes()) + ":" + p(n.getSeconds());
    });
  }

  $("reload").addEventListener("click", function () { setMessage(""); loadList(); });

  function renderList(items) {
    var ul = $("list");
    ul.textContent = "";
    $("list-empty").hidden = items.length > 0;
    items.forEach(function (it) {
      var li = document.createElement("li");
      li.className = "s-" + it.status;

      var title = document.createElement("div");
      title.className = "title";
      title.textContent = it.title;
      li.appendChild(title);

      var meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = "申請日時 " + fmt(it.createdAt) + (it.courseId ? "　コースID " + it.courseId : "");
      li.appendChild(meta);

      var st = document.createElement("div");
      st.className = "status";
      st.appendChild(document.createTextNode("状況　"));
      var badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = STATUS[it.status] || it.status;
      st.appendChild(badge);
      li.appendChild(st);

      if (it.reviewComment) {
        var rv = document.createElement("div");
        rv.className = "review";
        var rvh = document.createElement("b");
        rvh.textContent = "審査者のコメント";
        rv.appendChild(rvh);
        rv.appendChild(document.createTextNode(it.reviewComment));
        li.appendChild(rv);
      }
      if (it.comment) {
        var mine = document.createElement("div");
        mine.className = "mine";
        var mh = document.createElement("b");
        mh.textContent = "申請時のコメント";
        mine.appendChild(mh);
        mine.appendChild(document.createTextNode(it.comment));
        li.appendChild(mine);
      }
      ul.appendChild(li);
    });
  }

  // ── 注意点 → 入力 ──
  $("go-notice").addEventListener("click", function () {
    $("notice-check").checked = false;
    $("notice-next").disabled = true;
    show("notice");
  });
  $("notice-check").addEventListener("change", function () { $("notice-next").disabled = !this.checked; });
  $("notice-next").addEventListener("click", function () {
    $("form-input").value = "";
    $("form-title").value = "";
    $("form-comment").value = "";
    $("comment-count").textContent = "0";
    $("title-field").hidden = true;
    $("form-error").textContent = "";
    show("form");
  });

  Array.prototype.forEach.call(document.querySelectorAll("[data-back]"), function (b) {
    b.addEventListener("click", function () { openHome(""); });
  });

  // ── 入力 ──
  function looksLikeId(text) { return COURSE_ID.test(text.replace(/\s+/g, "")); }

  $("form-input").addEventListener("input", function () {
    var v = this.value.replace(/\s+/g, "");
    $("title-field").hidden = v === "" || looksLikeId(v);
  });
  $("form-comment").addEventListener("input", function () { $("comment-count").textContent = this.value.length; });

  $("apply-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("form-input").value.replace(/\s+/g, "");
    var isId = looksLikeId(input);
    if (!input) { $("form-error").textContent = "コースIDまたはセーブデータを入力してください"; return; }
    if (!isId && !$("form-title").value.trim()) { $("form-error").textContent = "セーブデータで申請する場合は、コース名を入力してください"; return; }
    if (!window.confirm("この内容で申請します。よろしいですか？")) return;

    var btn = $("form-submit");
    btn.disabled = true;
    $("form-error").textContent = "";
    request("POST", "/apply-api/apply", {
      input: input,
      title: isId ? "" : $("form-title").value.trim(),
      comment: $("form-comment").value.trim()
    }).then(function (r) {
      btn.disabled = false;
      if (r.status === 401) { toLogin(errorText(r)); return; }
      if (r.status !== 200 || !r.data.ok) { $("form-error").textContent = errorText(r); return; }
      openHome("申請しました。");
    });
  });

  // ── 起動 ──
  if (!API || API.indexOf("your-server") !== -1) {
    document.body.insertAdjacentHTML("afterbegin", '<p class="error" style="padding:8px 16px">config.js のサーバーURL（apiBase）を設定してください。</p>');
  }
  if (session) openHome(""); else show("login");
})();
