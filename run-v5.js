/* Plotcopy batch modification — 2026-12-29
 * Based on https://github.com/zetdal/plotcopy/blob/main/run.js (zetdal).
 * Upstream SHA-256: cef87dac8c59f02a0ce023a187a0d192925962b5434f36d90a008d92ea32b5bc
 * No public license declaration observed. The requester reports permission from the original author; no general redistribution license is implied.
 * Unofficial; real ZETA API compatibility has not been tested.
 */
try {
(function () {
  if (location.protocol !== "https:" || !["zeta-ai.io","www.zeta-ai.io"].includes(location.hostname)) { alert("제타 공식 웹사이트에서만 실행하세요."); return; }
  if (window.__ZCLONE__ && !window.__ZCLONE_BATCH__) { alert("기존 복제 도구가 실행 중입니다. 페이지 새로고침 후 개조판을 실행하세요."); return; }
  if (window.__ZCLONE_BATCH__) {
    window.__ZCLONE_BATCH__.toggle();
    return;
  }
  var API = "https://api.zeta-ai.io";
  var GAP = 1500;
  var MAX_TOTAL = 20;
  var MAX_PER = 10;
  var stopRequested = false;
  var refreshing = false;
  var fatal = false, cooldownUntil = 0;
  var items = [], selections = new Map(), results = [];
  var controls = [], totalEl, progressEl, resultEl, searchEl, releaseEl, startBtn, stopBtn, retryBtn;
  var UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  var AUTH = {};
  // Diagnostic flags never contain token values, URLs, or plot contents.
  var officialRequests = 0, authDiagEl = null;
  function showAuthDiagnostic() {
    if (!authDiagEl) return;
    authDiagEl.textContent = "인증 확인: 공식 API 요청 " + officialRequests + "회 감지 · 인증 헤더 " + (AUTH.authorization ? "확인됨" : "미확인");
  }
  var lastCall = 0, busy = false;
  var statusEl, logEl, listEl, box, pill;
  var nativeFetch = window.fetch, origFetch = nativeFetch.bind(window);
  var XOP = XMLHttpRequest.prototype.open, XSH = XMLHttpRequest.prototype.setRequestHeader;
  var xhrUrls = new WeakMap();
  var allowedHeaders = new Set(["authorization", "x-csrf-token", "x-xsrf-token"]);
  function exactApi(u) {
    try { return new URL(u, location.href).origin === API; } catch (_) { return false; }
  }
  function keep(k, v) {
    k = String(k).toLowerCase();
    if (!allowedHeaders.has(k)) return;
    AUTH[k] = String(v);
    showAuthDiagnostic();
  }
  function grab(h) {
    try { new Headers(h).forEach(function(v,k){keep(k,v);}); } catch (_) {}
  }
  function fetchHook(input, init) {
    try {
      if (exactApi(typeof input === "string" ? input : input.url || input.href)) {
        officialRequests++; showAuthDiagnostic();
        if (input && input.headers) grab(input.headers);
        if (init && init.headers) grab(init.headers);
      }
    } catch (_) {}
    return nativeFetch.apply(this, arguments);
  }
  function openHook(m,u) {
    xhrUrls.set(this, String(u));
    if (exactApi(u)) { officialRequests++; showAuthDiagnostic(); }
    return XOP.apply(this, arguments);
  }
  function headerHook(k,v) {
    if (exactApi(xhrUrls.get(this))) keep(k,v);
    return XSH.apply(this, arguments);
  }
  window.fetch = fetchHook;
  XMLHttpRequest.prototype.open = openHook;
  XMLHttpRequest.prototype.setRequestHeader = headerHook;
  function cleanup() {
    if (busy || refreshing) { say("작업이 끝난 뒤 닫아 주세요."); return; }
    if (window.fetch === fetchHook) window.fetch = nativeFetch;
    if (XMLHttpRequest.prototype.open === openHook) XMLHttpRequest.prototype.open = XOP;
    if (XMLHttpRequest.prototype.setRequestHeader === headerHook) XMLHttpRequest.prototype.setRequestHeader = XSH;
    AUTH = {};
    box.remove(); pill.remove(); delete window.__ZCLONE_BATCH__;
  }

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }
  function trunc(s, n) {
    s = s == null ? "" : String(s);
    return s.length > n ? s.slice(0, n) + "..." : s;
  }
  function bare(u) {
    return u ? String(u).split("?")[0] : u;
  }
  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    });
  }
  function log(msg) {
    if (!logEl) return;
    logEl.textContent += msg + "\n";
    logEl.scrollTop = logEl.scrollHeight;
  }
  function say(msg) {
    if (statusEl) statusEl.textContent = msg;
  }
  async function throttle() {
    var wait = lastCall + GAP - Date.now();
    if (wait > 0) await sleep(wait);
    if (fatal) throw new Error("서버 제한 또는 인증 오류로 중단됨");
    lastCall = Date.now();
  }
  // Preserve diagnostic metadata, never include request bodies, tokens or raw server messages.
  function errorHint(raw) {
    var out=[];
    var safeFields=["plotId","name","longDescription","narrator","characters","description","chatProfiles","imageUrl","shortDescription","hashtags","about","creatorComment","lorebookIds","stylePreset","infoBoxSetting","cyoaSetting","plugins","intros","conversation","messages","senderId","tempId","coverImageUrl","exampleConversations","isPrivate","width","height","aspectRatio","images","status"];
    try {
      var obj=JSON.parse(raw);
      var candidates=[obj&&obj.code,obj&&obj.errorCode,obj&&obj.error&&obj.error.code,obj&&obj.type];
      var codes=candidates.filter(function(v){return typeof v==="string"&&/^[A-Z][A-Z0-9_-]{2,63}$/.test(v);});
      if(codes.length)out.push("코드 "+Array.from(new Set(codes)).join(", "));
    } catch(_) {}
    var fields=safeFields.filter(function(f){return new RegExp("(^|[^a-zA-Z0-9_])"+f+"([^a-zA-Z0-9_]|$)","i").test(raw);});
    if(fields.length)out.push("관련 항목 "+fields.join(", "));
    var types=[];
    if(/required|missing|필수|누락/i.test(raw))types.push("필수값/누락");
    if(/invalid|validation|유효|형식/i.test(raw))types.push("유효성/형식");
    if(/too long|max length|length limit|길이 제한/i.test(raw))types.push("길이 제한");
    if(/not found|존재하지/i.test(raw))types.push("참조 없음");
    if(types.length)out.push(types.join(", "));
    return out.join(" · ");
  }
  function failStatus(status, retryAfter) {
    if ([401,403,429].includes(status)) fatal = true;
    if (status === 429) {
      var seconds=Number(retryAfter), date=Date.parse(retryAfter||"");
      cooldownUntil=Date.now()+Math.max(60000,retryAfter&&Number.isFinite(seconds)?seconds*1000:Number.isFinite(date)?date-Date.now():0);
    }
    var e = new Error("HTTP " + status + (status === 429 ? " — 요청 제한, 작업 중단" : ""));
    e.status = status;
    return e;
  }
  async function api(method, path, body, form) {
    if (!path.startsWith("/") || path.startsWith("//")) throw new Error("허용되지 않은 API 경로");
    var url = new URL(path, API);
    if (url.origin !== API) throw new Error("허용되지 않은 API 주소");
    await throttle();
    var headers = Object.assign({}, AUTH);
    var init = {method:method, headers:headers, credentials:"include", redirect:"error", referrerPolicy:"no-referrer"};
    if (body != null) {
      init.body = form ? body : JSON.stringify(body);
      if (!form) headers["content-type"] = "application/json";
    }
    var res = await origFetch(url.href, init);
    if (!res.ok) {
      var err=failStatus(res.status,res.headers.get("Retry-After"));
      var endpoint=url.pathname.replace(new RegExp(UUID_RE,"gi"),":id");
      var hint="";
      try { hint=errorHint((await res.text()).slice(0,24000)); } catch(_) {}
      err.message += " · "+method+" "+endpoint+(hint?" · "+hint:"");
      if ((res.status===400||res.status===422) && method!=="GET") fatal=true;
      throw err;
    }
    var raw = await res.text();
    try { return raw ? JSON.parse(raw) : null; } catch (_) { throw new Error("서버 응답 형식 오류"); }
  }
  async function getBlob(url) {
    var u = new URL(url, location.href);
    if (u.protocol !== "https:") throw new Error("HTTPS 이미지 주소만 허용");
    await throttle();
    // 이미지 CDN에는 인증 헤더, 쿠키, referrer를 보내지 않는다.
    var res = await origFetch(u.href, {credentials:"omit", referrerPolicy:"no-referrer", redirect:"error"});
    if (!res.ok) { var err=failStatus(res.status,res.headers.get("Retry-After"));err.message+=" · 이미지 내려받기";throw err; }
    return await res.blob();
  }
  async function dims(blob) {
    if (window.createImageBitmap) {
      var bmp = await window.createImageBitmap(blob);
      var d = { w: bmp.width, h: bmp.height };
      if (bmp.close) bmp.close();
      return d;
    }
    return await new Promise(function (resolve, reject) {
      var img = new Image();
      var u = URL.createObjectURL(blob);
      img.onload = function () {
        resolve({ w: img.naturalWidth, h: img.naturalHeight });
        URL.revokeObjectURL(u);
      };
      img.onerror = function () { reject(new Error("이미지 해석 실패")); };
      img.src = u;
    });
  }
  async function upChar(plotId, charId, url) {
    var blob = await getBlob(url);
    var d = await dims(blob);
    var fd = new FormData();
    fd.append("images", blob, "blob");
    fd.append("widths", String(d.w));
    fd.append("heights", String(d.h));
    fd.append("aspectRatios", String(d.w / d.h));
    var r = await api("POST", "/v2/plots/" + plotId + "/characters/" + charId + "/images", fd, true);
    var it = r && r.results && r.results[0];
    if (!it || it.type !== "Success") throw new Error("캐릭터 이미지 업로드 실패");
    return it.imageUrl;
  }
  async function upProf(plotId, cpId, url) {
    var blob = await getBlob(url);
    var d = await dims(blob);
    var fd = new FormData();
    fd.append("image", blob, "blob");
    fd.append("width", String(d.w));
    fd.append("height", String(d.h));
    fd.append("aspectRatio", String(d.w / d.h));
    var r = await api("PUT", "/v2/plots/" + plotId + "/chat-profiles/" + cpId + "/images", fd, true);
    if (!r || !r.imageUrl) throw new Error("프로필 이미지 업로드 실패");
    return r.imageUrl;
  }

  function localePrefix() {
    var seg = location.pathname.split("/")[1];
    return "/" + (seg && seg.length === 2 ? seg : "ko");
  }
  async function createPlot() {
    await throttle();
    var res = await origFetch(localePrefix() + "/plots/create", { credentials: "include", redirect: "follow" });
    if (!res.ok) throw failStatus(res.status, res.headers.get("Retry-After"));
    if (new URL(res.url, location.href).origin !== location.origin) throw new Error("생성 주소 확인 실패");
    var re = new RegExp("plots/(" + UUID_RE + ")/edit");
    var m = re.exec(res.url || "");
    if (m) return m[1];
    var html = await res.text();
    m = re.exec(html);
    return m ? m[1] : null;
  }

  function copyObj(o) {
    var n = {};
    Object.keys(o).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function remapIds(v, map) {
    if (typeof v === "string") return map[v] || v;
    if (Array.isArray(v)) return v.map(function (x) { return remapIds(x, map); });
    if (v && typeof v === "object") {
      var n = {};
      Object.keys(v).forEach(function (k) { n[map[k] || k] = remapIds(v[k], map); });
      return n;
    }
    return v;
  }
  function countHits(v, map) {
    var hits = 0;
    (function walk(x) {
      if (typeof x === "string") { if (map[x]) hits++; return; }
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (x && typeof x === "object") Object.keys(x).forEach(function (k) { if (map[k]) hits++; walk(x[k]); });
    })(v);
    return hits;
  }

  async function run(job) {
    var srcId = job.id, nid = job.target || null;
    var creationAttempted = false, modified = false, warnings = [];
    function warn(msg) { warnings.push(msg); log(msg); }
    try {
      log("원본 읽는 중...");
      var src = await api("GET", "/v1/plots/" + srcId + "/creator");
      var D = src.draft || src;
      var pick = function (k) { return D[k] != null ? D[k] : src[k]; };
      if (src.mode && src.mode !== "STORY_CHAT") throw new Error("스토리챗 플롯만 복제할 수 있어요 (" + src.mode + ")");
      var srcChars = D.characters || [];
      if (!srcChars.length) throw new Error("원본에 캐릭터가 없어요");
      // Preserve the original title exactly; adding suffixes may violate ZETA title constraints.
      var name = pick("name");
      if(typeof name!=="string" || !name.trim()) throw new Error("원본 제목이 비어 있어 복제를 시작할 수 없어요.");
      var rel = job.release === true;
      if (!nid) {
        log("새 플롯 만드는 중...");
        creationAttempted = true;
        nid = await createPlot();
        if (!nid) throw new Error("새 플롯 ID 확인 실패. 목록에서 생성 여부를 확인하세요.");
      }
      if (nid === srcId) throw new Error("원본과 같은 플롯이에요");
      var tgt = await api("GET", "/v1/plots/" + nid + "/creator");
      var TD = tgt.draft || tgt;
      var tchars = TD.characters || [];
      if (TD.name || TD.longDescription || tchars.length > 1 || (tchars[0] && tchars[0].name)) {
        throw new Error("대상 플롯이 비어 있지 않아서 중단했어요");
      }
      // 어떤 본문도 기록하기 전에 비공개 설정을 적용하고 확인한다.
      modified = true;
      await api("PATCH", "/v1/plots/" + nid + "/private", {isPrivate:true});
      var privacy = await api("GET", "/v1/plots/" + nid + "/creator");
      if (privacy.isPrivate !== true) throw new Error("비공개 상태 확인 실패 — 본문 저장 중단");
      var blank = tchars[0] && tchars[0].id;

      var idMap = {};
      var chars = srcChars.map(function (sc, i) {
        var nidc = i === 0 && blank ? blank : uuid();
        idMap[sc.id] = nidc;
        return { sid: sc.id, nid: nidc, name: sc.name, description: sc.description, imageUrl: null, srcImage: sc.imageUrl };
      });
      var profs = (D.chatProfiles || []).map(function (sp) {
        return { sid: sp.id, nid: uuid(), name: sp.name, summary: sp.summary, description: sp.description, isUsingDefaultName: !!sp.isUsingDefaultName, imageUrl: null, srcImage: sp.imageUrl };
      });
      var lorebookIds = D.lorebookIds || (src.lorebooks || []).map(function (l) { return l.id; });
      var longDescription = pick("longDescription") || "";
      var narrator = pick("narrator") || "";

      log("기본 내용 저장 중...");
      await api("PATCH", "/v1/plots/" + nid, {
        name: name,
        longDescription: longDescription,
        narrator: narrator,
        characters: chars.map(function (c) { return { id: c.nid, name: c.name, description: c.description }; }),
        chatProfiles: profs.map(function (p) { return { id: p.nid, isUsingDefaultName: p.isUsingDefaultName }; }),
        lorebookIds: lorebookIds
      });

      for (var i = 0; i < chars.length; i++) {
        var c = chars[i];
        var list = [];
        try {
          var lr = await api("GET", "/v2/plots/" + srcId + "/characters/" + c.sid + "/images/creator");
          list = (lr && lr.images) || [];
        } catch (e) {
          if (fatal) throw e;
          warn(c.name + " 이미지 목록을 못 읽었어요");
        }
        for (var j = 0; j < list.length; j++) {
          try {
            log(c.name + " 이미지 올리는 중 (" + (j + 1) + "/" + list.length + ")");
            var up = await upChar(nid, c.nid, list[j].imageUrl);
            if (j === 0) c.imageUrl = up;
          } catch (e2) {
            if (fatal) throw e2;
            warn("이미지 업로드 실패" + (j === 0 ? " (원본 이미지를 참조로 연결)" : ""));
            if (j === 0) c.imageUrl = bare(list[j].imageUrl);
          }
        }
        if (!c.imageUrl && c.srcImage) {
          c.imageUrl = bare(c.srcImage);
          warn(c.name + " 이미지는 원본을 참조로 연결했어요");
        }
      }

      for (var k = 0; k < profs.length; k++) {
        var p = profs[k];
        var purl = null;
        try {
          var pr = await api("GET", "/v2/plots/" + srcId + "/chat-profiles/" + p.sid + "/images/original");
          purl = pr && pr.imageUrl;
        } catch (e3) {
          if (fatal) throw e3;
          if (e3.status !== 404) warn("프로필 이미지를 못 읽었어요");
        }
        if (purl) {
          try {
            log("프로필 이미지 올리는 중");
            p.imageUrl = await upProf(nid, p.nid, purl);
          } catch (e4) {
            if (fatal) throw e4;
            warn("프로필 이미지 업로드 실패 (참조로 연결)");
            p.imageUrl = bare(purl);
          }
        } else if (p.srcImage) {
          p.imageUrl = bare(p.srcImage);
          warn("프로필 이미지 원본 참조");
        }
      }

      var introMap = {};
      var srcIntroIds = [];
      var intros = (D.intros || []).map(function (it) {
        var conv = it.conversation || {};
        var newIntroId = uuid();
        srcIntroIds.push(it.id || null);
        if (it.id) introMap[it.id] = newIntroId;
        var msgs = (conv.messages || []).map(function (m) {
          var n = copyObj(m);
          if (n.senderId && idMap[n.senderId]) n.senderId = idMap[n.senderId];
          n.tempId = Date.now() + "-" + Math.random();
          return n;
        });
        if (it.coverImageUrl) warn("인트로 커버 이미지는 원본 참조");
        return {
          id: newIntroId,
          name: it.name != null ? it.name : null,
          description: it.description != null ? it.description : null,
          coverImageUrl: it.coverImageUrl ? bare(it.coverImageUrl) : null,
          conversation: { messages: msgs, cyoaChoices: conv.cyoaChoices || null },
          publicConversationMessageCount: it.publicConversationMessageCount,
          playerCharacterSelectionIndex: it.playerCharacterSelectionIndex,
          backgroundAudioUrl: it.backgroundAudioUrl || null,
          backgroundAudioDurationSeconds: it.backgroundAudioDurationSeconds || null
        };
      });
      var aboutSrc = D.about || null;
      var about = {
        characters: aboutSrc && aboutSrc.characters && aboutSrc.characters.length
          ? aboutSrc.characters.map(function (ac) {
              return { characterId: idMap[ac.characterId] || ac.characterId, name: ac.name, description: ac.description };
            })
          : chars.map(function (c2) { return { characterId: c2.nid, name: c2.name, description: null }; }),
        contents: aboutSrc && aboutSrc.contents && aboutSrc.contents.length ? aboutSrc.contents : [{ type: "text", content: "" }]
      };

      var baseMap = {};
      chars.forEach(function (c4) { baseMap[c4.sid] = c4.nid; });
      profs.forEach(function (p4) { baseMap[p4.sid] = p4.nid; });
      var srcPlugins = D.plugins != null ? D.plugins : (src.plugins || null);
      function buildMap(iMap) {
        var m = copyObj(baseMap);
        Object.keys(iMap).forEach(function (k) { m[k] = iMap[k]; });
        return m;
      }
      var plugins = srcPlugins ? remapIds(srcPlugins, buildMap(introMap)) : null;
      if (srcPlugins && srcPlugins.length) {
        log("플러그인 " + srcPlugins.length + "개, ID " + countHits(srcPlugins, buildMap(introMap)) + "곳 새로 연결");
      }



      log("전체 설정 저장 중...");
      await api("PUT", "/v1/plots/" + nid, {
        plotId: nid,
        chatProfiles: profs.map(function (p2) {
          return { id: p2.nid, name: p2.name, imageUrl: bare(p2.imageUrl), summary: p2.summary, description: p2.description, isUsingDefaultName: p2.isUsingDefaultName };
        }),
        imageUrl: null,
        shortDescription: pick("shortDescription") || "",
        hashtags: [],
        isAboutPublic: !!pick("isAboutPublic"),
        about: about,
        isCreatorCommentPublic: !!pick("isCreatorCommentPublic"),
        creatorComment: pick("creatorComment") || "",
        isExampleConversationPublic: !!pick("isExampleConversationPublic"),
        lorebookIds: lorebookIds,
        stylePreset: D.stylePreset != null ? D.stylePreset : (src.stylePreset || null),
        infoBoxSetting: D.infoBoxSetting != null ? D.infoBoxSetting : (src.infoBoxSetting || null),
        cyoaSetting: D.cyoaSetting != null ? D.cyoaSetting : (src.cyoaSetting || null),
        plugins: plugins,
        name: name,
        longDescription: longDescription,
        narrator: narrator,
        characters: chars.map(function (c3) {
          return { id: c3.nid, imageUrl: bare(c3.imageUrl), name: c3.name, description: c3.description };
        }),
        intros: intros,
        exampleConversations: D.exampleConversation || D.exampleConversations || []
      });

      if (srcPlugins && srcPlugins.length) {
        try {
          log("플러그인 연결 확인 중...");
          var chk = await api("GET", "/v1/plots/" + nid + "/creator");
          var CD = chk.draft || chk;
          var realIntros = CD.intros || [];
          var realMap = {};
          var changed = false;
          srcIntroIds.forEach(function (sidI, idx) {
            var real = realIntros[idx] && realIntros[idx].id;
            if (!sidI || !real) return;
            realMap[sidI] = real;
            if (real !== introMap[sidI]) changed = true;
          });
          var gotPlugins = CD.plugins || [];
          if (changed || gotPlugins.length !== srcPlugins.length) {
            log(changed ? "서버가 인트로 ID를 바꿔서 플러그인을 다시 맞춰요" : "플러그인이 덜 저장돼서 다시 저장해요");
            plugins = remapIds(srcPlugins, buildMap(changed ? realMap : introMap));
            await api("PATCH", "/v1/plots/" + nid, { plugins: plugins, lorebookIds: lorebookIds });
          }
          log("플러그인 " + srcPlugins.length + "개 복사됨");
        } catch (e8) {
          if (fatal) throw e8;
          warn("플러그인 확인 실패");
        }
      }

      try {
        var cs = await api("GET", "/v1/creator/plots/" + srcId + "/comment-setting");
        if (cs && cs.windowStatus) {
          await api("PATCH", "/v1/creator/plots/" + nid + "/comment-setting", { status: cs.windowStatus });
        }
      } catch (e5) {
        if (fatal) throw e5;
        warn("댓글 설정은 복사하지 못했어요");
      }

      try {
        var pi = await api("GET", "/v2/plots/" + srcId + "/images/creator");
        if (pi && pi.images && pi.images.length) warn("플롯 이미지 " + pi.images.length + "장은 복사되지 않았어요");
      } catch (e6) { if (fatal) throw e6; warn("대표 이미지 확인 실패"); }
      if (D.imageUrl || D.initialRoomImageUrl) warn("플롯 커버 이미지는 복사되지 않았어요");

      if (rel) {
        var preRelease = await api("GET", "/v1/plots/" + nid + "/creator");
        if (preRelease.isPrivate !== true) throw new Error("비공개 상태 미확인 — 등록 취소");
        log("등록 중...");
        await api("PATCH", "/v1/plots/" + nid + "/status", { status: "RELEASE" });
      }

      var finalState = await api("GET", "/v1/plots/" + nid + "/creator");
      if (finalState.isPrivate !== true) {
        await api("PATCH", "/v1/plots/" + nid + "/private", {isPrivate:true});
        finalState = await api("GET", "/v1/plots/" + nid + "/creator");
        if (finalState.isPrivate !== true) throw new Error("최종 비공개 상태 확인 실패 — 직접 확인 필요");
        warn("최종 검사에서 비공개 재적용");
      }
      if (rel && finalState.status !== "RELEASE") throw new Error("등록 상태 확인 실패 — 복제본 편집에서 확인해 주세요.");
      if (rel) log("비공개 등록 상태 확인 완료");
      return {job:job, id:nid, state:warnings.length?"warning":"success", detail:(rel?"비공개 등록 확인"+(warnings.length?" / ":""):"")+warnings.join(" / ")};
    } catch (e7) {
      // 생성/수정 요청 이후 오류는 서버에서 실제 반영되었을 수 있어 재시도 금지.
      return {job:job, id:nid, state:"failed", detail:e7 instanceof TypeError ? "네트워크 오류 — 서버 반영 여부 확인 필요" : e7.message,
        retryable:!creationAttempted && !modified && !nid};
    }
  }

  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  }
  async function loadList() {
    var seen = {};
    var out = [];
    var combos = [["true", "RELEASE"], ["false", "RELEASE"], ["true", "PRERELEASE"], ["false", "PRERELEASE"]];
    for (var i = 0; i < combos.length; i++) {
      var cursor = null;
      for (var pg = 0; pg < 8; pg++) {
        var q = "/v1/plots/creator?limit=15&isPrivate=" + combos[i][0] + "&orderBy.property=UPDATED_AT&orderBy.direction=DESC&status=" + combos[i][1] + "&modes=STORY_CHAT" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
        var r = null;
        try {
          r = await api("GET", q);
        } catch (e) {
          throw e;
        }
        var arr = (r && r.plots) || [];
        var added = 0;
        arr.forEach(function (p) {
          var id = p.id || p.plotId;
          if (id && new RegExp("^"+UUID_RE+"$","i").test(id) && !seen[id]) {
            seen[id] = 1;
            out.push({ id: id, name: p.name || (p.draft && p.draft.name) || "(제목 없음)", st: combos[i][1], pv: combos[i][0] });
            added++;
          }
        });
        if (!r || !r.nextCursor || !added) break;
        cursor = r.nextCursor;
      }
    }
    return { items: out, authFail: false };
  }

  function currentEditId() {
    var m = new RegExp("plots/("+UUID_RE+")/edit").exec(location.pathname);
    return m ? m[1] : null;
  }
  function button(label, fn, parent) {
    var b = el("button","padding:8px 10px;font:inherit;background:#35304e;color:#fff;border:1px solid #686080;border-radius:9px;cursor:pointer;",label);
    b.onclick = fn; (parent || head).appendChild(b); return b;
  }
  function counter() {
    return Array.from(selections.values()).reduce(function(a,b){return a+b;},0);
  }
  function update() {
    var n=counter();
    totalEl.textContent=selections.size+"종 · 총 "+n+"개 (최대 "+MAX_TOTAL+"개)";
    startBtn.disabled=busy||refreshing||fatal||n===0||n>MAX_TOTAL;
    stopBtn.disabled=!busy||stopRequested;
    retryBtn.disabled=busy||refreshing||fatal||!results.some(function(r){return r.retryable;});
    controls.forEach(function(c){c.disabled=busy||refreshing;});
  }
  function setCount(id,v) {
    if (busy||refreshing) return;
    v=Math.max(0,Math.min(MAX_PER,Math.floor(Number(v)||0)));
    if(v) selections.set(id,v); else selections.delete(id);
    update();
  }
  function renderList() {
    listEl.textContent="";
    var q=searchEl.value.toLowerCase().trim();
    items.filter(function(it){return !q||it.name.toLowerCase().includes(q);}).forEach(function(it){
      var row=el("div","display:flex;align-items:center;gap:8px;padding:9px 5px;border-bottom:1px solid #3c3850;");
      var check=el("input","width:18px;height:18px;"); check.type="checkbox"; check.checked=selections.has(it.id);
      var title=el("div","flex:1;min-width:0;overflow-wrap:anywhere;");
      title.appendChild(el("div","font-weight:600;",it.name));
      title.appendChild(el("small","color:#b5accf;",(it.pv==="true"?"비공개":"공개")+" · "+(it.st==="RELEASE"?"등록":"미등록")));
      var num=el("input","width:58px;padding:7px;background:#262238;color:white;border:1px solid #686080;border-radius:8px;");
      num.type="number"; num.min=0;num.max=MAX_PER;num.step=1;num.value=selections.get(it.id)||0; num.setAttribute("aria-label",it.name+" 복제 수량");
      num.disabled=check.disabled=busy||refreshing;
      check.onchange=function(){setCount(it.id,check.checked?Number(num.value)||1:0);num.value=selections.get(it.id)||0;};
      num.onchange=function(){setCount(it.id,num.value);num.value=selections.get(it.id)||0;check.checked=selections.has(it.id);};
      row.append(check,title,num);listEl.appendChild(row);
    });
  }
  function renderResults() {
    resultEl.textContent="";
    results.forEach(function(r){
      var row=el("div","padding:6px;border-bottom:1px solid #3c3850;");
      row.appendChild(el("div","",({success:"완료",warning:"일부 누락",failed:"실패",skipped:"미실행"}[r.state]||r.state)+" · "+r.job.label+" #"+r.job.number));
      if(r.detail)row.appendChild(el("small","display:block;color:#e6bda3;overflow-wrap:anywhere;",r.detail));
      if(r.id)button("편집 열기",function(){if(!busy)location.href=localePrefix()+"/plots/"+r.id+"/edit";},row).disabled=busy;
      resultEl.appendChild(row);
    });
  }
  async function refresh() {
    if(busy||refreshing)return;
    if(Date.now()<cooldownUntil){say("요청 제한 대기 중: "+Math.ceil((cooldownUntil-Date.now())/1000)+"초");return;}
    refreshing=true; fatal=false; update(); renderList();
    say("내 플롯 목록을 불러오는 중…");
    try{
      var r=await loadList(); items=r.items;
      var valid=new Set(items.map(function(x){return x.id;}));
      selections.forEach(function(_,id){if(!valid.has(id))selections.delete(id);});
      say(items.length+"개 확인됨. 복제할 플롯과 수량을 선택하세요.");
    }catch(e){
      items=[];selections.clear();
      if (e.status === 401) {
        say(AUTH.authorization ? "HTTP 401: 인증 헤더가 감지됐지만 제타에서 거절했어요. 복제 중단. 다시 로그인 후 새 화면에서 한 번만 확인해 주세요." : "HTTP 401: 제타 인증 헤더를 확인하지 못했어요. 접기 → 제타 검색에서 새로운 검색어로 검색 → 펼치기 → 도구 새로고침. 계속 실패하면 인증 확인 줄을 캡처해 주세요.");
      } else if (e.status === 403) { say("HTTP 403: 제타에서 접근을 거절했어요. 작업을 중단했습니다."); }
      else if (e.status === 429) { say("HTTP 429: 서버 요청 제한. 대기 시간이 끝난 후 새로고침해 주세요."); }
      else { say("목록을 불러오지 못했어요. "+e.message); }
      showAuthDiagnostic();
    }finally{refreshing=false;renderList();update();}
  }
  function buildJobs(){
    var jobs=[];
    items.forEach(function(it){
      var n=selections.get(it.id)||0;
      for(var i=1;i<=n;i++)jobs.push({id:it.id,label:it.name,number:i,numbered:true,release:releaseEl.checked});
    });
    return jobs;
  }
  async function batch(jobs, replaceFailures){
    if(busy||refreshing||fatal||!jobs.length||jobs.length>MAX_TOTAL)return;
    var owned=new Set(items.map(function(it){return it.id;}));
    if(jobs.some(function(j){return !owned.has(j.id)||(j.target&&!owned.has(j.target));})){say("내 목록에서 확인된 플롯만 사용 가능");return;}
    if(!confirm(jobs.length+"개 복제를 시작할까요? 모든 복제본에 원본 제목을 그대로 유지하고 비공개를 적용합니다."+(releaseEl.checked?" 원본 등록 여부와 관계없이 복제본의 비공개 등록을 시도합니다.":" 미등록 상태로 유지합니다.")))return;
    busy=true;stopRequested=false;
    if(!replaceFailures)results=[];else results=results.filter(function(r){return !r.retryable;});
    logEl.textContent="";progressEl.max=jobs.length;progressEl.value=0;
    update();renderList();renderResults();
    var completed=0, failureDetail="";
    try{
      for(var i=0;i<jobs.length;i++){
        if(stopRequested||fatal){
          jobs.slice(i).forEach(function(job){results.push({job:job,state:"skipped",detail:"중단되어 실행하지 않음",retryable:!failureDetail&&!job.target});});break;
        }
        var j=jobs[i];
        say((i+1)+"/"+jobs.length+" · "+j.label+" 복제 중");
        var r=await run(j);results.push(r);completed++;
        if(r.state==="failed"){failureDetail=r.detail;fatal=true;}
        progressEl.value=completed;renderResults();
      }
    }finally{
      busy=false;update();renderList();renderResults();
      say("처리 "+completed+"/"+jobs.length+" · 완료 "+results.filter(r=>r.state==="success").length+" · 일부 누락 "+results.filter(r=>r.state==="warning").length+" · 실패 "+results.filter(r=>r.state==="failed").length+(failureDetail?" · 첫 실패에서 중단: "+failureDetail+(results.some(r=>r.state==="failed"&&r.id)?" · 불완전한 복제본은 편집 열기로 확인":""):fatal?" · 서버 제한/인증 오류로 중단":stopRequested?" · 사용자 중단":""));
    }
  }
  box=el("section","position:fixed;left:0;right:0;bottom:0;height:min(72vh,650px);z-index:2147483647;background:#201d2b;color:#f7f4ff;font:13px/1.5 system-ui,sans-serif;display:flex;flex-direction:column;gap:7px;padding:10px;box-sizing:border-box;border-top:2px solid #a298ec;box-shadow:0 -8px 30px #0008;");
  var head=el("div","display:flex;gap:6px;align-items:center;flex-wrap:wrap;");
  head.appendChild(el("strong","flex:1;font-size:17px;","플롯 일괄 복제 · v5"));
  controls.push(button("새로고침",refresh));
  button("접기",function(){setOpen(false);});
  button("닫기",cleanup);
  var selectRow=el("div","display:flex;gap:6px;align-items:center;flex-wrap:wrap;");
  searchEl=el("input","flex:1;min-width:100px;padding:8px;background:#302b40;border:1px solid #686080;color:white;border-radius:8px;");
  searchEl.placeholder="내 플롯 검색";searchEl.oninput=renderList;selectRow.appendChild(searchEl);controls.push(searchEl);
  controls.push(button("전체 선택",function(){selections.clear();items.slice(0,MAX_TOTAL).forEach(it=>selections.set(it.id,1));renderList();update();},selectRow));
  controls.push(button("해제",function(){selections.clear();renderList();update();},selectRow));
  controls.push(button("ID 입력",function(){
    var v=prompt("내 플롯 주소 또는 ID를 입력하세요");if(!v)return;
    var m=new RegExp(UUID_RE,"i").exec(v),it=m&&items.find(x=>x.id.toLowerCase()===m[0].toLowerCase());
    if(!it){say("내 목록에서 확인된 플롯만 선택할 수 있어요.");return;}
    searchEl.value="";setCount(it.id,1);renderList();
  },selectRow));
  statusEl=el("div","color:#d1c8f2;","");
  authDiagEl=el("div","color:#bcb5d5;font-size:11px;",""); showAuthDiagnostic();
  listEl=el("div","flex:1;min-height:60px;overflow:auto;");
  var options=el("label","display:flex;gap:6px;align-items:center;");
  releaseEl=el("input","");releaseEl.type="checkbox";options.append(releaseEl,document.createTextNode("복제본 자동 등록 (비공개 · 기본 해제)"));controls.push(releaseEl);
  var actions=el("div","display:flex;gap:6px;align-items:center;flex-wrap:wrap;");
  totalEl=el("strong","flex:1;","");actions.appendChild(totalEl);
  startBtn=button("복제 시작",function(){
    var jobs=buildJobs(),cur=currentEditId();
    if(jobs.length===1&&cur&&cur!==jobs[0].id&&items.some(it=>it.id===cur && it.st==="PRERELEASE")&&confirm("현재 빈 플롯에 붙여넣을까요? 취소하면 새 플롯을 만듭니다."))jobs[0].target=cur;
    batch(jobs,false);
  },actions);
  stopBtn=button("중단",function(){stopRequested=true;say("현재 복제 완료 후 중단합니다.");update();},actions);
  retryBtn=button("안전 재시도",function(){batch(results.filter(r=>r.retryable).map(r=>r.job),true);},actions);
  progressEl=el("progress","width:100%;height:9px;");progressEl.max=1;progressEl.value=0;
  resultEl=el("div","max-height:100px;overflow:auto;");
  logEl=el("div","height:48px;overflow:auto;background:#15131d;padding:5px;white-space:pre-wrap;font:11px monospace;overflow-wrap:anywhere;");
  box.append(head,selectRow,statusEl,authDiagEl,listEl,options,actions,progressEl,resultEl,logEl);
  pill=el("button","position:fixed;right:12px;bottom:90px;z-index:2147483647;display:none;background:#55478e;color:white;padding:10px;border:0;border-radius:18px;","일괄 복제");
  function setOpen(v){box.style.display=v?"flex":"none";pill.style.display=v?"none":"block";}
  pill.onclick=function(){setOpen(true);};document.body.append(box,pill);
  window.__ZCLONE_BATCH__={toggle:function(){setOpen(box.style.display==="none");}};
  refresh();

})();
} catch (err) {
  alert("ZCLONE error: " + (err && err.message ? err.message : err));
}
