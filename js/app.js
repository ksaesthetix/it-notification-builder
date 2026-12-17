/* Inigo Incident Notification Builder
 *
 * Templates and impacted options are loaded from config/templates.json.
 * The logo is loaded from assets/inigo-logo.png (embedded in the .eml as an inline image).
 * Changes made in the page (templates / options) are kept in this browser (localStorage)
 * until the shared templates.json changes, at which point they are merged in.
 */
(function(){
  "use strict";
  var CONFIG_URL = "config/templates.json";
  var LOGO_URL = "assets/inigo-logo.png";
  var DEFAULT_BANNER = "Technology - Service Notification";
  var LS_KEY = "inigoNotificationBuilder.v2";
  var $ = function(id){ return document.getElementById(id); };
  var each = function(list, fn){ Array.prototype.forEach.call(list, fn); };

  // Short fingerprint of the shared config, so a changed templates.json is noticed.
  function fingerprint(str){
    var h = 5381;
    for(var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return "c" + h.toString(36);
  }
  function blobToDataUrl(blob){
    return new Promise(function(resolve, reject){
      var r = new FileReader();
      r.onload = function(){ resolve(r.result); };
      r.onerror = function(){ reject(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function fatal(text){
    var m = $("msg"); m.textContent = text; m.className = "msg show err";
    each(document.querySelectorAll(".actions .btn"), function(b){ b.disabled = true; });
  }

  // ---------- bootstrap: load the shared config and the logo, then start the builder
  Promise.all([
    fetch(CONFIG_URL, {cache: "no-cache"}).then(function(r){
      if(!r.ok) throw new Error("HTTP " + r.status + " loading " + CONFIG_URL);
      return r.text();
    }),
    fetch(LOGO_URL).then(function(r){ return r.ok ? r.blob().then(blobToDataUrl) : ""; }).catch(function(){ return ""; })
  ]).then(function(res){
    var cfg = JSON.parse(res[0]);
    cfg.stamp = fingerprint(res[0]);
    init(cfg, res[1]);
  }).catch(function(e){
    fatal("Could not load the builder configuration (" + e.message + "). " +
          "If you opened this file directly from disk, run it from a web server (e.g. the GitHub Pages link) instead.");
  });

function init(CONFIG, LOGO_DATA){
  function loadStore(){
    try{
      var saved = JSON.parse(window.localStorage.getItem(LS_KEY));
      if(saved && saved.stamp === CONFIG.stamp && saved.templates && saved.options) return saved;
      if(saved && saved.templates && saved.options){
        // The shared templates.json has changed: take its templates, but keep any templates
        // and options this browser added that the shared file doesn't already have.
        var merged = JSON.parse(JSON.stringify(CONFIG));
        var names = merged.templates.map(function(t){ return t.name.toLowerCase(); });
        saved.templates.forEach(function(t){
          var known = merged.templates.some(function(x){ return x.id === t.id; });
          if(!known && names.indexOf(String(t.name).toLowerCase()) < 0) merged.templates.push(t);
        });
        ["areas","systems"].forEach(function(k){
          (saved.options[k] || []).forEach(function(o){ if((merged.options[k] || (merged.options[k] = [])).indexOf(o) < 0) merged.options[k].push(o); });
        });
        return merged;
      }
    }catch(e){}
    return JSON.parse(JSON.stringify(CONFIG));
  }
  var store = loadStore();
  if(!store.options.areas) store.options.areas = [];
  if(!store.options.systems) store.options.systems = [];
  function persist(){ try{ window.localStorage.setItem(LS_KEY, JSON.stringify(store)); return true; }catch(e){ return false; } }
  var STATUSES = [
    {key:"Investigating", bg:"#F4A6A6", fg:"#7A1010", intro:"We are aware of an issue and are actively investigating."},
    {key:"Identified",    bg:"#00A1E9", fg:"#FFFFFF", intro:"The cause of the issue has been identified and a fix is being worked on."},
    {key:"Update",        bg:"#385C73", fg:"#FFFFFF", intro:"Here is the latest update on this incident."},
    {key:"Monitoring",    bg:"#009C93", fg:"#FFFFFF", intro:"A fix has been applied and we are monitoring the results."},
    {key:"Resolved",      bg:"#82C661", fg:"#221F1F", intro:"This incident has been resolved and services are operating normally."},
    {key:"Scheduled Maintenance", bg:"#5F7689", fg:"#FFFFFF", intro:"Planned maintenance is scheduled. Please review the details below.", simple:true},
    {key:"Technology Advisory", bg:"#FFF5CB", fg:"#221F1F", intro:"Please read this advisory and take note of the information below.", simple:true}
  ];
  var RICH = ["desc","impact","workaround","nextSteps","contact"];
  var state = {status: STATUSES[0], align: "center", subjectEdited: false, impMode: "areas", sel: []};

  function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function val(id){ return $(id).value.trim(); }
  function isResolved(){ return state.status.key === "Resolved"; }
  function isSimple(){ return !!state.status.simple; }
  function isAdvisory(){ return state.status.key === "Technology Advisory"; }
  function isMaint(){ return state.status.key === "Scheduled Maintenance"; }
  function splitAddr(s){ return String(s||"").split(/[;,]/).map(function(x){ return x.trim(); }).filter(Boolean); }

  // ---------- status buttons & alignment
  var grid = $("statusGrid");
  STATUSES.forEach(function(s, i){
    var b = document.createElement("button");
    b.type = "button"; b.textContent = s.key;
    b.style.background = s.bg; b.style.color = s.fg;
    b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
    b.addEventListener("click", function(){
      state.status = s;
      each(grid.children, function(c){ c.setAttribute("aria-pressed", c === b ? "true" : "false"); });
      render();
    });
    grid.appendChild(b);
  });
  each($("alignSeg").children, function(b){
    b.addEventListener("click", function(){
      state.align = b.getAttribute("data-align");
      each($("alignSeg").children, function(c){ c.setAttribute("aria-pressed", c === b ? "true" : "false"); });
      render();
    });
  });

  // ---------- date + 5-minute time pickers
  function pad(n){ return (n < 10 ? "0" : "") + n; }
  function buildPicker(id){
    var host = $(id);
    var d = document.createElement("input"); d.type = "date"; d.setAttribute("aria-label", "Date");
    var h = document.createElement("select"); h.setAttribute("aria-label", "Hour");
    var m = document.createElement("select"); m.setAttribute("aria-label", "Minutes");
    h.appendChild(new Option("HH", ""));
    for(var i = 0; i < 24; i++) h.appendChild(new Option(pad(i), pad(i)));
    m.appendChild(new Option("MM", ""));
    for(var j = 0; j < 60; j += 5) m.appendChild(new Option(pad(j), pad(j)));
    [d, h, m].forEach(function(c){
      host.appendChild(c);
      c.addEventListener("change", function(){
        if(c === h && h.value && !m.value) m.value = "00";
        if(c !== d && h.value && !d.value){ var t = new Date(); d.value = t.getFullYear() + "-" + pad(t.getMonth()+1) + "-" + pad(t.getDate()); }
        render();
      });
      c.addEventListener("input", render);
    });
    host._parts = {d:d, h:h, m:m};
  }
  function pickerText(id){
    var p = $(id)._parts; if(!p.d.value) return "";
    var bits = p.d.value.split("-");
    var dt = new Date(+bits[0], +bits[1]-1, +bits[2], p.h.value ? +p.h.value : 0, p.m.value ? +p.m.value : 0);
    var dateStr = dt.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
    return p.h.value ? dateStr + ", " + p.h.value + ":" + (p.m.value || "00") : dateStr;
  }
  // Maintenance window, e.g. "Sat, 31 Oct 2026, 18:00 – 22:00" (end date shown only if different).
  function windowText(){
    var s = pickerText("started"), e = pickerText("ends");
    if(!e) return s;
    if(!s) return "until " + e;
    var ps = $("started")._parts, pe = $("ends")._parts;
    if(ps.d.value === pe.d.value && pe.h.value) e = pe.h.value + ":" + (pe.m.value || "00");
    return s + " – " + e;
  }
  function pickerDate(id){
    var p = $(id)._parts; if(!p.d.value) return null;
    var b = p.d.value.split("-");
    return new Date(+b[0], +b[1]-1, +b[2], p.h.value ? +p.h.value : 0, p.m.value ? +p.m.value : 0);
  }
  function pickerTime(id){ var p = $(id)._parts; return p.h.value ? p.h.value + ":" + (p.m.value || "00") : ""; }
  // Pieces for the prominent maintenance-window panel in the email.
  function windowBlock(){
    var sd = pickerDate("started"), ed = pickerDate("ends");
    if(!sd && !ed) return null;
    var longDate = function(d){ return d.toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"}); };
    var shortDate = function(d){ return d.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}); };
    var st = pickerTime("started"), et = pickerTime("ends");
    var out = {};
    if(sd && ed && $("started")._parts.d.value !== $("ends")._parts.d.value){
      out.date = shortDate(sd) + (st ? ", " + st : "") + "  to  " + shortDate(ed) + (et ? ", " + et : "");
      out.time = "";
    } else {
      out.date = longDate(sd || ed);
      out.time = st && et ? st + " – " + et : (st ? "From " + st : (et ? "Until " + et : ""));
    }
    if(sd && ed && st && et && ed > sd){
      var mins = Math.round((ed - sd) / 60000), h = Math.floor(mins / 60), m = mins % 60;
      out.dur = (h ? h + (h === 1 ? " hour" : " hours") : "") + (h && m ? " " : "") + (m ? m + " minutes" : "");
    }
    return out;
  }
  function pickerClear(id){ var p = $(id)._parts; p.d.value = ""; p.h.value = ""; p.m.value = ""; }
  buildPicker("started"); buildPicker("ends"); buildPicker("nextUpdate");

  // ---------- impacted areas / systems
  var HINTS = {
    areas: "(optional – business areas, not system names)",
    systems: "(optional – systems affected, e.g. for maintenance)"
  };
  function setImpMode(mode, keepSel){
    state.impMode = mode === "systems" ? "systems" : "areas";
    if(!keepSel) state.sel = [];
    each($("impSeg").children, function(b){ b.setAttribute("aria-pressed", b.getAttribute("data-mode") === state.impMode ? "true" : "false"); });
    $("areasHint").textContent = HINTS[state.impMode];
    renderChips();
  }
  function renderChips(){
    var host = $("areas"); host.innerHTML = "";
    var opts = store.options[state.impMode].slice();
    state.sel.forEach(function(x){ if(opts.indexOf(x) < 0) opts.push(x); });
    opts.forEach(function(name){
      var on = state.sel.indexOf(name) >= 0;
      var chip = document.createElement("span"); chip.className = "chip" + (on ? " on" : "");
      var t = document.createElement("button");
      t.type = "button"; t.textContent = name; t.setAttribute("aria-pressed", on ? "true" : "false");
      t.addEventListener("click", function(){
        var i = state.sel.indexOf(name);
        if(i >= 0) state.sel.splice(i, 1); else state.sel.push(name);
        renderChips(); render();
        focusChip(name);
      });
      var rm = document.createElement("button");
      rm.type = "button"; rm.className = "rm"; rm.textContent = "×";
      rm.title = "Remove this option"; rm.setAttribute("aria-label", "Remove option " + name);
      rm.addEventListener("click", function(){
        if(!window.confirm('Remove "' + name + '" from the list of options?')) return;
        var list = store.options[state.impMode], i = list.indexOf(name);
        if(i >= 0) list.splice(i, 1);
        var j = state.sel.indexOf(name); if(j >= 0) state.sel.splice(j, 1);
        persist(); renderChips(); render();
      });
      chip.appendChild(t); chip.appendChild(rm); host.appendChild(chip);
    });
  }
  function focusChip(name){
    each($("areas").querySelectorAll("button:not(.rm)"), function(b){ if(b.textContent === name) b.focus(); });
  }
  function impactedAreas(){
    var opts = store.options[state.impMode];
    return state.sel.slice().sort(function(a, b){
      var ia = opts.indexOf(a), ib = opts.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
  }
  function addOption(){
    var name = val("optNew").replace(/\s+/g, " ");
    if(!name) return;
    var list = store.options[state.impMode];
    var existing = list.filter(function(x){ return x.toLowerCase() === name.toLowerCase(); })[0];
    if(existing) name = existing; else { list.push(name); persist(); }
    if(state.sel.indexOf(name) < 0) state.sel.push(name);
    $("optNew").value = "";
    renderChips(); render();
  }
  each($("impSeg").children, function(b){
    b.addEventListener("click", function(){
      var mode = b.getAttribute("data-mode");
      if(mode !== state.impMode){ setImpMode(mode); render(); }
    });
  });
  $("optAdd").addEventListener("click", addOption);
  $("optNew").addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); addOption(); } });

  // ---------- templates
  function fillTplSelect(selectedId){
    var sel = $("template"); sel.innerHTML = "";
    sel.appendChild(new Option("Blank – no template", ""));
    store.templates.forEach(function(t){ sel.appendChild(new Option(t.name, t.id)); });
    sel.value = selectedId || "";
  }
  function findTpl(id){ return store.templates.filter(function(t){ return t.id === id; })[0]; }
  function setRich(id, html){
    // Template HTML is re-sanitised with the same whitelist used for pasted content.
    var doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    $(id).innerHTML = cleanChildren(doc.body, false);
    tidy($(id));
  }
  function richSource(id){ return richEmpty(id) ? "" : cleanChildren($(id), false); }
  function formHasContent(){
    return val("title") || val("summary") || !richEmpty("desc") || !richEmpty("impact") || !richEmpty("workaround") || !richEmpty("nextSteps");
  }
  function applyTemplate(t){
    if(t.status) each(grid.children, function(b){ if(b.textContent === t.status && b.getAttribute("aria-pressed") !== "true") b.click(); });
    $("priority").value = t.priority || "";
    $("title").value = t.title || "";
    $("summary").value = t.summary || "";
    setRich("desc", t.desc); setRich("impact", t.impact);
    setRich("workaround", t.workaround); setRich("nextSteps", t.nextSteps);
    setImpMode(t.impactedMode);
    state.sel = (t.impacted || []).slice(); renderChips();
    ["to","cc","bcc"].forEach(function(id){ if(t[id]) $(id).value = t[id]; });
    ["title","desc","impact"].forEach(function(id){ $(id).classList.remove("invalid"); });
    state.subjectEdited = false;
    render();
  }
  var lastTpl = "";
  $("template").addEventListener("change", function(){
    var t = findTpl($("template").value);
    if(!t){ lastTpl = ""; return; }
    if(formHasContent() && !window.confirm('Replace the current wording with the "' + t.name + '" template?')){
      $("template").value = lastTpl; return;
    }
    lastTpl = t.id;
    applyTemplate(t);
  });
  $("tplSave").addEventListener("click", function(){
    var current = findTpl($("template").value);
    var name = window.prompt("Template name (shown in the template list):", current ? current.name : val("title"));
    if(name === null) return;
    name = name.trim().replace(/\s+/g, " ");
    if(!name){ showMsg("Please give the template a name."); return; }
    var existing = store.templates.filter(function(t){ return t.name.toLowerCase() === name.toLowerCase(); })[0];
    if(existing && !window.confirm('A template called "' + existing.name + '" already exists. Replace it with the current details?')) return;
    var t = {
      id: existing ? existing.id : "t" + Date.now().toString(36),
      name: name, status: state.status.key, priority: val("priority"),
      title: val("title"), summary: val("summary"),
      desc: richSource("desc"), impact: richSource("impact"),
      workaround: richSource("workaround"), nextSteps: richSource("nextSteps"),
      impactedMode: state.impMode, impacted: impactedAreas(),
      to: val("to"), cc: val("cc"), bcc: val("bcc")
    };
    if(existing) store.templates[store.templates.indexOf(existing)] = t; else store.templates.push(t);
    var ok = persist();
    fillTplSelect(t.id); lastTpl = t.id;
    showMsg(ok ? 'Template "' + name + '" saved in this browser. To share it with the team, use "Export templates" and commit the file to the repo.'
               : 'Template "' + name + '" added for this session only (this browser is blocking storage). Use "Export templates" to keep it.', ok);
  });
  $("tplDelete").addEventListener("click", function(){
    var t = findTpl($("template").value);
    if(!t){ showMsg("Choose a template from the list first, then press Delete."); return; }
    if(!window.confirm('Delete the "' + t.name + '" template? The current form contents are not changed.')) return;
    store.templates.splice(store.templates.indexOf(t), 1);
    persist(); fillTplSelect(""); lastTpl = "";
    showMsg('Template "' + t.name + '" deleted from this browser.', true);
  });
  // Export this browser's templates/options as templates.json (commit it to the repo to share).
  $("tplExport").addEventListener("click", function(){
    var cfg = {options: store.options, templates: store.templates};
    var blob = new Blob([JSON.stringify(cfg, null, 2) + "\n"], {type: "application/json"});
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "templates.json";
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    showMsg("templates.json downloaded with " + store.templates.length + " templates. Replace config/templates.json in the GitHub repo with it and everyone gets the same templates.", true);
  });
  // Import a templates.json (e.g. one a colleague exported) into this browser.
  $("tplImport").addEventListener("click", function(){ $("tplFile").click(); });
  $("tplFile").addEventListener("change", function(){
    var f = $("tplFile").files[0]; $("tplFile").value = "";
    if(!f) return;
    f.text().then(function(txt){
      var cfg = JSON.parse(txt);
      if(!cfg || !Array.isArray(cfg.templates) || !cfg.options) throw new Error("not a templates file");
      if(!window.confirm('Replace the templates and options in this browser with the ' + cfg.templates.length + ' templates from "' + f.name + '"?')) return;
      store = {stamp: CONFIG.stamp, options: {areas: cfg.options.areas || [], systems: cfg.options.systems || []}, templates: cfg.templates};
      persist(); fillTplSelect(""); lastTpl = ""; renderChips(); render();
      showMsg("Imported " + store.templates.length + " templates from " + f.name + ".", true);
    }).catch(function(e){ showMsg("Couldn't import that file: " + e.message); });
  });
  // Discard local changes and go back to the shared templates.json.
  $("tplReset").addEventListener("click", function(){
    if(!window.confirm("Discard the templates and options saved in this browser and reload the shared ones from the repo?")) return;
    try{ window.localStorage.removeItem(LS_KEY); }catch(e){}
    window.location.reload();
  });

  // ---------- rich-text editors
  var TOOLS = [
    {cmd:"bold", label:"B", title:"Bold (Ctrl+B)", style:"font-weight:700"},
    {cmd:"italic", label:"I", title:"Italic (Ctrl+I)", style:"font-style:italic"},
    {cmd:"underline", label:"U", title:"Underline (Ctrl+U)", style:"text-decoration:underline"},
    {sep:true},
    {cmd:"insertUnorderedList", label:"• List", title:"Bulleted list"},
    {cmd:"insertOrderedList", label:"1. List", title:"Numbered list"},
    {sep:true},
    {cmd:"link", label:"Link", title:"Add a link to the selected text"},
    {cmd:"removeFormat", label:"Clear", title:"Remove formatting from the selection"}
  ];
  var toolButtons = [];
  RICH.forEach(function(id){
    var body = $(id);
    var wrap = document.createElement("div"); wrap.className = "rte";
    var bar = document.createElement("div"); bar.className = "rte-bar"; bar.setAttribute("role", "toolbar");
    TOOLS.forEach(function(t){
      if(t.sep){ var s = document.createElement("span"); s.className = "sep"; bar.appendChild(s); return; }
      var b = document.createElement("button");
      b.type = "button"; b.textContent = t.label; b.title = t.title; b.setAttribute("aria-label", t.title);
      if(t.style) b.setAttribute("style", t.style);
      b.addEventListener("mousedown", function(e){ e.preventDefault(); });
      b.addEventListener("click", function(){
        body.focus();
        if(t.cmd === "link"){
          var url = window.prompt("Link address (https://… or mailto:…)", "https://");
          if(url && /^(https?:\/\/|mailto:)/i.test(url.trim())){
            var sel = window.getSelection();
            if(sel && sel.isCollapsed) document.execCommand("insertText", false, url.trim());
            document.execCommand("createLink", false, url.trim());
          }
        } else if(t.cmd === "removeFormat"){
          document.execCommand("removeFormat"); document.execCommand("unlink");
        } else {
          document.execCommand(t.cmd, false, null);
        }
        tidy(body); updateTools(); render();
      });
      if(/^(bold|italic|underline|insert)/.test(t.cmd)) toolButtons.push({b:b, cmd:t.cmd, body:body});
      bar.appendChild(b);
    });
    body.parentNode.insertBefore(wrap, body);
    wrap.appendChild(bar); wrap.appendChild(body);
    body.addEventListener("input", function(){ tidy(body); render(); });
    body.addEventListener("paste", function(e){
      var cd = e.clipboardData; if(!cd) return;
      e.preventDefault();
      var html = cd.getData("text/html");
      if(html){
        var doc = new DOMParser().parseFromString(html, "text/html");
        document.execCommand("insertHTML", false, cleanChildren(doc.body, false));
      } else {
        document.execCommand("insertText", false, cd.getData("text/plain"));
      }
    });
  });
  function tidy(body){
    if(!body.textContent.trim() && !body.querySelector("li")) body.innerHTML = "";
  }
  function updateTools(){
    toolButtons.forEach(function(t){
      var on = false;
      try{ on = document.activeElement === t.body && document.queryCommandState(t.cmd); }catch(e){}
      t.b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  document.addEventListener("selectionchange", updateTools);
  try{ document.execCommand("defaultParagraphSeparator", false, "div"); }catch(e){}

  // Whitelist sanitiser. email=true adds inline, Outlook-safe styling.
  function cleanChildren(node, email){
    var out = "";
    each(node.childNodes, function(c){ out += cleanNode(c, email); });
    return out;
  }
  function cleanNode(n, email){
    if(n.nodeType === 3) return esc(n.nodeValue);
    if(n.nodeType !== 1) return "";
    var tag = n.tagName.toLowerCase();
    if(/^(script|style|head|title|meta|link|xml|template|iframe|object|img|svg)$/.test(tag)) return "";
    var kids = cleanChildren(n, email);
    switch(tag){
      case "br": return "<br>";
      case "b": case "strong": return kids ? "<b>" + kids + "</b>" : "";
      case "i": case "em": return kids ? "<i>" + kids + "</i>" : "";
      case "u": return kids ? "<u>" + kids + "</u>" : "";
      case "ul": case "ol":
        if(!email) return "<" + tag + ">" + kids + "</" + tag + ">";
        var list = "<" + tag + ' style="margin:4px 0 4px 0;padding:0 0 0 24px;text-align:left;">' + kids + "</" + tag + ">";
        if(state.align === "center"){
          return '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;border-collapse:collapse;"><tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#221F1F;text-align:left;">' + list + "</td></tr></table>";
        }
        return list;
      case "li": return email ? '<li style="margin:0 0 4px;">' + kids + "</li>" : "<li>" + kids + "</li>";
      case "div": case "p": case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": case "blockquote":
        if(tag.charAt(0) === "h" && tag !== "blockquote" && kids) kids = "<b>" + kids + "</b>";
        return email ? '<div style="margin:0;">' + (kids || "<br>") + "</div>" : "<div>" + (kids || "<br>") + "</div>";
      case "a":
        var href = (n.getAttribute("href") || "").trim();
        if(/^(https?:\/\/|mailto:)/i.test(href)){
          return '<a href="' + esc(href) + '"' + (email ? ' style="color:#009C93;text-decoration:underline;"' : "") + ">" + kids + "</a>";
        }
        return kids;
      default:
        var st = (n.getAttribute("style") || "").toLowerCase();
        if(kids){
          if(/font-weight\s*:\s*(bold|[6-9]00)/.test(st)) kids = "<b>" + kids + "</b>";
          if(/font-style\s*:\s*italic/.test(st)) kids = "<i>" + kids + "</i>";
          if(/text-decoration[^;]*underline/.test(st)) kids = "<u>" + kids + "</u>";
        }
        return kids;
    }
  }
  function richEmpty(id){ var b = $(id); return !b.textContent.trim() && !b.querySelector("li"); }
  function richHtml(id){ return richEmpty(id) ? "" : cleanChildren($(id), true); }

  // ---------- subject & next update
  function autoSubject(){
    var subj = "[" + state.status.key.toUpperCase() + "]" + (isAdvisory() ? "" : " Technology Notification");
    if(val("title")) subj += (isAdvisory() ? " " : " – ") + val("title");
    var areas = impactedAreas();
    if(areas.length) subj += " (" + (areas.length > 2 ? "multiple " + state.impMode : areas.join(", ")) + ")";
    return subj;
  }
  function nextUpdateText(){
    var t = val("nextText"), d = pickerText("nextUpdate");
    if(t) return t;
    if(d) return d;
    return isResolved() ? "No further updates are planned for this incident." : "";
  }

  // ---------- email HTML (table-based, inline styles, Outlook-safe)
  function buildEmail(logoSrc){
    var s = state.status, a = state.align;
    var F = "font-family:Arial,Helvetica,sans-serif;";
    function section(label, bodyHtml){
      return '<tr><td style="padding:0 32px 18px;' + F + 'text-align:' + a + ';">' +
        '<div style="' + F + 'font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#009C93;margin:0 0 6px;">' + esc(label) + '</div>' +
        '<div style="' + F + 'font-size:15px;line-height:22px;color:#221F1F;">' + bodyHtml + '</div>' +
        '</td></tr>';
    }
    var DIV = '<tr><td style="padding:0 32px 18px;"><div style="border-top:1px solid #E4E7EB;font-size:0;line-height:0;">&nbsp;</div></td></tr>';
    var meta = [];
    if(!isSimple() && val("ref")) meta.push('<b>Ref:</b> ' + esc(val("ref")));
    if(val("priority")) meta.push('<b>Priority:</b> ' + esc(val("priority")));
    var st = (isAdvisory() || isMaint()) ? "" : pickerText("started");
    if(st) meta.push('<b>' + (isSimple() ? "Scheduled:" : "Started:") + '</b> ' + esc(st));

    var parts = [];
    if(!isSimple()) parts.push(section("Incident reference", esc(val("ref") || "—")));
    parts.push(section("Description", richHtml("desc") || "—"));
    var areas = impactedAreas();
    if(areas.length){
      var ul = '<ul style="margin:4px 0 4px 0;padding:0 0 0 24px;text-align:left;">' +
        areas.map(function(x){ return '<li style="margin:0 0 4px;">' + esc(x) + '</li>'; }).join("") + '</ul>';
      if(a === "center") ul = '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;border-collapse:collapse;"><tr><td style="' + F + 'font-size:15px;line-height:22px;color:#221F1F;text-align:left;">' + ul + '</td></tr></table>';
      parts.push(section(state.impMode === "systems" ? "Impacted systems" : "Impacted areas", ul));
    }
    parts.push(section("Impact", richHtml("impact") || "—"));
    if(!isSimple()){
      parts.push(section("Workarounds / user actions", richHtml("workaround") || "No action is required from you at this time."));
      if(!richEmpty("nextSteps")) parts.push(section("Next steps", richHtml("nextSteps")));
      var nu = nextUpdateText();
      if(nu) parts.push(section(isResolved() ? "Further updates" : "Next update", esc(nu)));
    }
    var rows = parts.join(DIV);
    var win = isMaint() ? windowBlock() : null;
    var winHtml = "";
    if(win){
      winHtml = '<tr><td style="padding:0 32px 20px;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#F1F4F7;border:1px solid #D3DBE3;border-top:3px solid ' + s.bg + ';">' +
        '<tr><td style="padding:12px 16px;' + F + 'text-align:' + a + ';">' +
          '<div style="' + F + 'font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#007A73;margin:0 0 6px;">Maintenance window</div>' +
          '<div style="' + F + 'font-size:18px;line-height:26px;font-weight:bold;color:#221F1F;">' + esc(win.date) +
            (win.time ? '<span style="color:#98A2B0;font-weight:normal;">&nbsp;&nbsp;|&nbsp;&nbsp;</span>' + esc(win.time) : '') + '</div>' +
        '</td></tr></table>' +
      '</td></tr>';
    }
    var contact = richHtml("contact");

    return '' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F3F5;border-collapse:collapse;">' +
'<tr><td align="center" style="padding:24px 12px;">' +
  '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center" style="width:600px;max-width:600px;background:#FFFFFF;border-collapse:collapse;border:1px solid #E1E4E8;">' +
    '<tr><td align="center" style="background:#221F1F;padding:22px 24px 16px;">' +
      (logoSrc ? '<img src="' + logoSrc + '" width="40" height="70" alt="INIGO" style="display:block;border:0;width:40px;height:70px;margin:0 auto;">' : '') +
      '<div style="' + F + 'font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#FFE000;padding-top:12px;">' + esc(val("banner") || DEFAULT_BANNER) + '</div>' +
    '</td></tr>' +
    '<tr><td align="center" style="background:' + s.bg + ';padding:14px 24px;' + F + 'font-size:22px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:' + s.fg + ';">' + esc(s.key) + '</td></tr>' +
    '<tr><td style="padding:28px 32px 6px;' + F + 'text-align:' + a + ';">' +
      '<div style="' + F + 'font-size:22px;line-height:28px;font-weight:bold;color:#221F1F;margin:0 0 8px;">' + esc(val("title") || (isSimple() ? "Notification title" : "Incident title")) + '</div>' +
      '<div style="' + F + 'font-size:14px;line-height:20px;color:#5F7689;margin:0 0 6px;">' + esc(val("summary") || s.intro) + '</div>' +
      (meta.length ? '<div style="' + F + 'font-size:12px;line-height:18px;color:#385C73;margin:0 0 10px;">' + meta.join(' &nbsp;|&nbsp; ') + '</div>' : '') +
    '</td></tr>' +
    '<tr><td style="padding:10px 32px 22px;"><div style="border-top:3px solid #FFE000;font-size:0;line-height:0;width:60px;' + (a === "center" ? "margin:0 auto;" : "") + '">&nbsp;</div></td></tr>' +
    winHtml +
    rows +
    (contact ? '<tr><td style="padding:10px 32px 26px;' + F + 'text-align:' + a + ';font-size:13px;line-height:19px;color:#5F7689;">' + contact + '</td></tr>' : '') +
    '<tr><td align="center" style="background:#221F1F;padding:16px 24px;' + F + 'font-size:12px;line-height:18px;color:#FFFFFF;">' +
      'Inigo Insurance &nbsp;<span style="color:#FFE000;">|</span>&nbsp; ' + esc(val("team") || "Technology Team") +
    '</td></tr>' +
  '</table>' +
'</td></tr></table>';
  }

  // ---------- preview
  var NOTES = {
    "Scheduled Maintenance": "Scheduled Maintenance: incident reference, workarounds, next steps and next update are not used. Use Scheduled start and end for the maintenance window.",
    "Technology Advisory": "Technology Advisory: for awareness communications (e.g. security advisories). Incident reference, start time, workarounds and next update are not used."
  };
  function applyMode(){
    var simple = isSimple();
    $("refWrap").style.display = simple ? "none" : "";
    $("workaroundWrap").style.display = simple ? "none" : "";
    $("nextWrap").style.display = simple ? "none" : "";
    $("startedWrap").style.display = isAdvisory() ? "none" : "";
    $("endsWrap").style.display = isMaint() ? "" : "none";
    $("startedLbl").firstChild.nodeValue = simple ? "Scheduled start " : "Start time ";
    $("titleLbl").firstChild.nodeValue = simple ? "Title " : "Incident title ";
    var note = NOTES[state.status.key] || "";
    $("modeNote").textContent = note; $("modeNote").style.display = note ? "block" : "none";
  }
  function render(){
    applyMode();
    $("summary").placeholder = state.status.intro;
    $("nextLbl").textContent = isResolved() ? "Further updates (optional – defaults to 'No further updates')" : "Next update";
    if(!state.subjectEdited) $("subject").value = autoSubject();
    $("subjPreview").textContent = $("subject").value;
    $("preview").innerHTML = buildEmail(LOGO_DATA || LOGO_URL);
  }
  ["priority","banner","title","summary","ref","nextText","to","cc","bcc","team"].forEach(function(id){
    $(id).addEventListener("input", render); $(id).addEventListener("change", render);
  });
  $("subject").addEventListener("input", function(){ state.subjectEdited = $("subject").value !== autoSubject(); $("subjPreview").textContent = $("subject").value; });

  // ---------- validation
  function showMsg(text, ok){ var m = $("msg"); m.textContent = text; m.className = "msg show " + (ok ? "ok" : "err"); }
  function validate(){
    var bad = [];
    $("ref").classList.remove("invalid");
    (isSimple() ? ["title","to"] : ["title","ref","to"]).forEach(function(id){ $(id).classList.remove("invalid"); if(!val(id)) bad.push(id); });
    ["desc","impact"].forEach(function(id){ $(id).classList.remove("invalid"); if(richEmpty(id)) bad.push(id); });
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    ["to","cc","bcc"].forEach(function(id){
      $(id).classList.remove("invalid");
      if(!val(id) && id === "to") return;
      splitAddr(val(id)).forEach(function(a){ if(!emailRe.test(a) && bad.indexOf(id) < 0) bad.push(id); });
    });
    if(!val("to") && bad.indexOf("to") < 0) bad.push("to");
    bad.forEach(function(id){ $(id).classList.add("invalid"); });
    if(bad.length){ showMsg("Please complete or correct the highlighted fields (title, " + (isSimple() ? "" : "reference, ") + "description, impact and a valid To address are required)."); $(bad[0]).focus(); return false; }
    return true;
  }

  // ---------- .eml (opens as a new unsent message in Outlook desktop)
  function b64utf8(str){
    var bytes = new TextEncoder().encode(str), bin = "";
    for(var i = 0; i < bytes.length; i += 0x8000){ bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); }
    return btoa(bin);
  }
  function wrap76(s){ return s.replace(/(.{76})/g, "$1\r\n"); }
  function encHeader(s){ return /^[\x20-\x7E]*$/.test(s) ? s : "=?UTF-8?B?" + b64utf8(s) + "?="; }

  $("btnEml").addEventListener("click", function(){
    if(!validate()) return;
    var boundary = "----=_InigoNotif_" + Date.now().toString(36);
    var logoB64 = LOGO_DATA ? LOGO_DATA.split(",")[1] : "";
    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#F2F3F5;">' + buildEmail(logoB64 ? "cid:inigologo" : "") + '</body></html>';
    var h = [];
    h.push("To: " + splitAddr(val("to")).join(", "));
    if(val("cc")) h.push("Cc: " + splitAddr(val("cc")).join(", "));
    if(val("bcc")) h.push("Bcc: " + splitAddr(val("bcc")).join(", "));
    h.push("Subject: " + encHeader($("subject").value));
    h.push("X-Unsent: 1");
    h.push("MIME-Version: 1.0");
    h.push('Content-Type: multipart/related; type="text/html"; boundary="' + boundary + '"');
    var body = [
      "", "--" + boundary,
      'Content-Type: text/html; charset="utf-8"',
      "Content-Transfer-Encoding: base64", "",
      wrap76(b64utf8(html)), ""
    ];
    if(logoB64) body.push(
      "--" + boundary,
      'Content-Type: image/png; name="inigo-logo.png"',
      "Content-Transfer-Encoding: base64",
      "Content-ID: <inigologo>",
      'Content-Disposition: inline; filename="inigo-logo.png"', "",
      wrap76(logoB64), ""
    );
    body.push("--" + boundary + "--", "");
    var eml = h.join("\r\n") + "\r\n" + body.join("\r\n");
    var blob = new Blob([eml], {type: "message/rfc822"});
    var a = document.createElement("a");
    var fname = (state.status.key + " - " + val("title")).replace(/[^\w\- ]+/g, "").trim().slice(0, 80) || "Incident notification";
    a.href = URL.createObjectURL(blob); a.download = fname + ".eml";
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    showMsg("Email file downloaded. Open it – it will appear in Outlook as a new message from your mailbox. Review and press Send.", true);
  });

  // ---------- copy rich HTML + open mail client
  $("btnCopy").addEventListener("click", function(){
    if(!validate()) return;
    var node = $("preview");
    var ok = false;
    try{
      var range = document.createRange(); range.selectNodeContents(node);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      ok = document.execCommand("copy"); sel.removeAllRanges();
    }catch(e){ ok = false; }
    var q = [];
    if(val("cc")) q.push("cc=" + encodeURIComponent(splitAddr(val("cc")).join(",")));
    if(val("bcc")) q.push("bcc=" + encodeURIComponent(splitAddr(val("bcc")).join(",")));
    q.push("subject=" + encodeURIComponent($("subject").value));
    var link = ("mailto:" + splitAddr(val("to")).map(encodeURIComponent).join(",") + "?" + q.join("&")).replace(/%40/g, "@");
    showMsg(ok ? "Notification copied. A new email is opening – click in the body and paste (Ctrl+V), then Send."
               : "Couldn't copy automatically. Select the preview, copy it (Ctrl+C), then paste into the new email.", ok);
    window.location.href = link;
  });

  $("btnReset").addEventListener("click", function(){
    ["title","summary","ref","nextText","subject"].forEach(function(id){ $(id).value = ""; $(id).classList.remove("invalid"); });
    ["desc","impact","workaround","nextSteps"].forEach(function(id){ $(id).innerHTML = ""; $(id).classList.remove("invalid"); });
    pickerClear("started"); pickerClear("ends"); pickerClear("nextUpdate");
    state.sel = []; renderChips(); $("template").value = ""; lastTpl = "";
    state.subjectEdited = false; $("msg").className = "msg"; render();
  });

  fillTplSelect("");
  setImpMode("areas");
  render();
}
})();
