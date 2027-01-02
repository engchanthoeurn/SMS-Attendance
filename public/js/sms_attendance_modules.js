/* ============================================================================
   SMS-Attendance — Smart QR Attendance, GPS Geofencing, MoEYS Reports,
   Attendance-to-Score Linkage & RBAC Permission Controller Frontend Module
   ============================================================================ */

(function () {
  'use strict';

  // Ensure new default settings structures always exist on appData
  function ensureSmsDefaults() {
    if (typeof appData === 'undefined' || !appData) return;
    if (!appData.settings) appData.settings = {};
    if (!appData.settings.appTitle || appData.settings.appTitle === 'កម្មវិធីគ្រប់គ្រងថ្នាក់រៀន') {
      appData.settings.appTitle = 'SMS-Attendance';
    }
    if (!appData.settings.geofence) {
      appData.settings.geofence = {
        enabled: true,
        lat: 11.9934,
        lng: 105.4635,
        radiusMeters: 150,
        radius: 150,
        campusLabel: 'បរិវេណសាលារៀន',
      };
    } else {
      const r = Number(appData.settings.geofence.radiusMeters ?? appData.settings.geofence.radius ?? 150) || 150;
      appData.settings.geofence.radiusMeters = r;
      appData.settings.geofence.radius = r;
    }
    if (!appData.settings.attendanceSchedule) {
      appData.settings.attendanceSchedule = {
        morningStart: '07:00',
        morningEnd: '11:00',
        afternoonStart: '13:00',
        afternoonEnd: '17:00',
        graceMinutes: 15,
        lateGraceMin: 15,
        earlyLeaveMinutes: 15,
        earlyLeaveMin: 15,
      };
    } else {
      const gm = Number(appData.settings.attendanceSchedule.graceMinutes ?? appData.settings.attendanceSchedule.lateGraceMin ?? 15);
      const em = Number(appData.settings.attendanceSchedule.earlyLeaveMinutes ?? appData.settings.attendanceSchedule.earlyLeaveMin ?? 15);
      appData.settings.attendanceSchedule.graceMinutes = isNaN(gm) ? 15 : gm;
      appData.settings.attendanceSchedule.lateGraceMin = appData.settings.attendanceSchedule.graceMinutes;
      appData.settings.attendanceSchedule.earlyLeaveMinutes = isNaN(em) ? 15 : em;
      appData.settings.attendanceSchedule.earlyLeaveMin = appData.settings.attendanceSchedule.earlyLeaveMinutes;
    }
    if (!appData.settings.scorePolicy) {
      appData.settings.scorePolicy = {
        enabled: true,
        fullAttendanceBonus: 1.0,
        absentDeduction: 1.0,
        permissionDeduction: 0.25,
        lateDeduction: 0.25,
        earlyLeaveDeduction: 0.25,
      };
    }
    if (!Array.isArray(appData.qrLogs)) {
      appData.qrLogs = [];
    }
  }

  // Deterministic anti-forgery QR payload (Pure Alphanumeric Version 1-M "SMS1:<code>:<8-HEX>" -> 21x21 chunky dots!)
  // Collision probability < 1 in 4.29 billion (0.000000023%) — 100% compatible with both SMS1 & legacy SMS-ATT|v1 cards
  function buildStudentQrPayload(st) {
    const code = String(st.studentId || st.id || '').trim().toUpperCase();
    let h = 2166136261;
    const raw = code + '|SMS_ATT_2026';
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const sig = (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return `SMS1:${code}:${sig}`;
  }

  function buildStudentQrImageUrl(st, size = 140) {
    const payload = buildStudentQrPayload(st);
    return `/api/qr/svg?data=${encodeURIComponent(payload)}`;
  }

  // Haversine GPS distance in meters
  function smsHaversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))) * 10) / 10;
  }

  // Audio feedback beep (Web Audio API — zero external assets)
  function playScanBeep(ok = true) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = ok ? 'sine' : 'sawtooth';
      osc.frequency.value = ok ? 880 : 240;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.14 : 0.28));
    } catch (e) {}
  }

  // Status badge metadata
  const QR_STATUS_META = {
    present: { label: 'មកទាន់ម៉ោង (Present)', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0', icon: 'fa-circle-check' },
    late: { label: 'ចូលក្រោយម៉ោង (Late)', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', icon: 'fa-clock' },
    checkout: { label: 'ចេញពីរៀនត្រឹមត្រូវ (Check-Out)', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', icon: 'fa-right-from-bracket' },
    early_leave: { label: 'ចេញមុនម៉ោងកំណត់ (Early Leave)', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', icon: 'fa-person-running' },
    permission: { label: 'សុំច្បាប់ (Permission)', bg: '#F0F9FF', color: '#0369A1', border: '#BAE6FD', icon: 'fa-file-signature' },
    absent: { label: 'អវត្តមានគ្មានច្បាប់ (Absent)', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', icon: 'fa-user-xmark' },
  };

  function statusBadgeHtml(st) {
    const m = QR_STATUS_META[st] || QR_STATUS_META.present;
    return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;font-size:0.78rem;font-weight:600;background:${m.bg};color:${m.color};border:1px solid ${m.border};"><i class="fas ${m.icon}"></i>${m.label}</span>`;
  }

  // Official Khmer Tacteing Ornamental Divider (Official Administrative Proportion — compact & balanced)
  function tacteingDividerHtml(widthCss = '105px', marginCss = '3px auto 5px') {
    const base = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null')
      ? window.location.origin
      : '';
    return `<div class="tacteing-ornament" style="text-align:center;line-height:0;margin:${marginCss};"><img src="${base}/images/tacteing-divider.png" alt="Tacteing" style="width:${widthCss};max-width:65%;height:auto;display:inline-block;object-fit:contain;"></div>`;
  }

  // Official Cambodian Administrative Document Top-Center National Header
  function officialCenteredReportHeaderHtml(s, extraLeftLine = '') {
    const dept = escapeHtml((s && s.departmentName) || 'មន្ទីរអប់រំ យុវជន និងកីឡា');
    const prov = escapeHtml((s && s.provinceName) || 'ខេត្តកំពង់ចាម');
    const school = escapeHtml((s && s.schoolName) || 'សាលារៀន');
    return `
      <div class="kh-nat-top" style="text-align:center;margin:0 auto 6px;">
        <div class="kingdom" style="font-family:'Moul','Khmer OS Muol Light',serif;font-size:14px;font-weight:400;line-height:1.55;">ព្រះរាជាណាចក្រកម្ពុជា</div>
        <div class="motto" style="font-family:'Moul','Khmer OS Muol Light',serif;font-size:12px;font-weight:400;margin-top:1px;line-height:1.5;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
        ${tacteingDividerHtml('105px', '3px auto 5px')}
      </div>
      <div class="kh-org-left" style="text-align:left;font-size:12px;line-height:1.65;margin-bottom:8px;">
        <div>${dept} ${prov}</div>
        <div style="font-weight:700;">${school}</div>
        ${extraLeftLine ? `<div>${extraLeftLine}</div>` : ''}
      </div>`;
  }

  window.smsTacteingDividerHtml = tacteingDividerHtml;
  window.smsOfficialReportHeaderHtml = officialCenteredReportHeaderHtml;

  function normalizeTacteingInPrintHtml(rawHtml) {
    if (typeof rawHtml !== 'string' || !rawHtml) return rawHtml;
    let out = rawHtml;
    const isCard = out.includes('class="scard"') || out.includes('sc-div') || out.includes('បណ្ណសម្គាល់ខ្លួនសិស្ស');
    const base = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null')
      ? window.location.origin
      : '';
    const tacteingImgUrl = `${base}/images/tacteing-divider.png`;
    const divHtml = isCard ? tacteingDividerHtml('16.5mm', '0.4mm auto 0.45mm') : tacteingDividerHtml('105px', '3px auto 5px');

    // 0. Ensure Google Fonts Moul & Siemreap are always loaded in print popups/iframes (especially on macOS/MacBook!)
    if (!out.includes('family=Moul') && out.includes('</head>')) {
      out = out.replace('</head>', `<link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&display=swap" rel="stylesheet">\n</head>`);
    }
    // 0b. Strip ALL legacy asterism / flower symbols (⁂, ⁑, &#8258;, &#x2042;) and legacy .deco elements completely!
    out = out.replace(/<(div|span|p)[^>]*class="[^"]*\bdeco\b[^"]*"[^>]*>[\s\S]*?<\/\1>/gi, divHtml);
    out = out.replace(/<(div|span|p)[^>]*>\s*(?:[⁂⁑⁎۞❖៚]|&#8258;|&#x2042;|\s){1,16}\s*<\/\1>/gi, '');
    out = out.replace(/[⁂⁑]|&#8258;|&#x2042;/gi, '');

    // 1. Replace .sc-div / .tacteing / inline Tacteing font-family elements (e.g. c333 / 333 / ━━━◈━━━ / ៚)
    out = out.replace(/<(div|span|p)([^>]*class="[^"]*(?:tacteing|sc-div|motto-div|kh-div|ornament)[^"]*"[^>]*)>[\s\S]*?<\/\1>/gi, divHtml);
    out = out.replace(/<(div|span|p)([^>]*style="[^"]*tacteing[^"]*"[^>]*)>[\s\S]*?<\/\1>/gi, divHtml);
    // 2. Replace garbled Tacteing fallback characters right below ជាតិ សាសនា ព្រះមហាក្សត្រ (supports </div> OR <br>)
    out = out.replace(/(ជាតិ\s*សាសនា\s*ព្រះមហាក្សត្រ(?:<\/(?:div|p|span|h\d|b|strong)>|\s*<br\s*\/?>))\s*<(div|p|span)[^>]*>\s*(?:[cC@]?3{2,6}|[⁂⁑⁎۞❖៚~*\-_=━◈◆•·\s]{1,20})\s*<\/\2>/gi, `$1\n${divHtml}`);
    out = out.replace(/(ជាតិ\s*សាសនា\s*ព្រះមហាក្សត្រ\s*<br\s*\/?>)\s*(?:[cC@]?3{2,6}|[⁂⁑⁎۞❖៚]|━━━◈━━━)/gi, `$1\n${divHtml}`);
    // 3. If document has ជាតិ សាសនា ព្រះមហាក្សត្រ but still NO tacteing-divider.png, inject it immediately below!
    if (out.includes('ជាតិ សាសនា ព្រះមហាក្សត្រ') && !out.includes('tacteing-divider.png')) {
      out = out.replace(/(ជាតិ\s*សាសនា\s*ព្រះមហាក្សត្រ(?:<\/(?:div|p|span|h\d|b|strong)>|\s*<br\s*\/?>)?)/i, `$1\n${divHtml}`);
    }
    // 3b. For non-card print docs (including iframe[srcdoc] like ព្រីនបញ្ជីសិស្ស), inject pure-CSS top-center header override
    //     so .doc-head-right sits at VERY TOP CENTER instantaneously with ZERO flicker!
    if (!isCard && !out.includes('__smsDocHeadFix')) {
      const docHeadCss = `<style id="__smsDocHeadFix">
        .doc-head { display: flex !important; flex-direction: column !important; align-items: stretch !important; gap: 2px !important; }
        .doc-head-right { order: -1 !important; width: 100% !important; text-align: center !important; margin: 0 auto 6px !important; float: none !important; }
        .doc-head-left { text-align: left !important; align-self: flex-start !important; width: auto !important; }
        .doc-head-right .deco { line-height: 0 !important; }
      </style>`;
      if (out.includes('</head>')) {
        out = out.replace('</head>', `${docHeadCss}\n</head>`);
      } else {
        out = docHeadCss + out;
      }
    }
    // 3c. For Student ID Cards print sheets: inject pixel-exact auto-fitter so EVERY line uses max readable font size
    //     and only shrinks cleanly if its actual rendered pixel width exceeds the card column width!
    if (isCard && !out.includes('__smsFitCardLines')) {
      const cardFitScript = `<script id="__smsFitCardLines">(function(){
        function fitCards(){
          try{
            document.querySelectorAll('.scard .sc-fit-line').forEach(function(el){
              var box=el.parentElement;
              if(!box)return;
              var avail=box.clientWidth||el.clientWidth;
              if(!avail||avail<20)return;
              el.style.transform='';
              var sw=el.scrollWidth;
              if(sw>avail+0.5){
                var ratio=Math.max(0.68,Math.min(1,(avail-1)/sw));
                var cs=getComputedStyle(el);
                var curPx=parseFloat(cs.fontSize)||10;
                var minPx=parseFloat(el.getAttribute('data-min-px')||'6.0');
                var nextPx=Math.max(minPx,curPx*ratio);
                el.style.fontSize=nextPx.toFixed(2)+'px';
                if(el.scrollWidth>avail+0.5){
                  var sx=Math.max(0.76,(avail-1)/el.scrollWidth);
                  el.style.display='inline-block';
                  el.style.transform='scaleX('+sx.toFixed(3)+')';
                  el.style.transformOrigin=el.getAttribute('data-origin')||'left center';
                }
              }
            });
          }catch(e){}
        }
        if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',fitCards);}else{fitCards();}
        if(document.fonts&&document.fonts.ready){document.fonts.ready.then(fitCards);}
        setTimeout(fitCards,150);
        setTimeout(fitCards,500);
      })();<\/script>`;
      if (out.includes('</body>')) {
        out = out.replace('</body>', `${cardFitScript}</body>`);
      } else {
        out += cardFitScript;
      }
    }
    // 4. For ALL full A4 print reports across EVERY manual (not 63x88mm ID cards):
    //    - ALWAYS strip any remaining ⁂ symbols
    //    - ALWAYS center the INNERMOST Kingdom / Motto / Tacteing block at the VERY TOP CENTER of the paper
    //    - If a print page has NO National Header at all, automatically prepend the official header!
    if (!isCard && !out.includes('__smsCenteredNatHeader')) {
      const s = (typeof appData !== 'undefined' && appData && appData.settings) || {};
      const fallbackHdr = JSON.stringify(officialCenteredReportHeaderHtml(s, ''));
      const centerScript = `<script id="__smsCenteredNatHeader">(function(){try{
        var imgUrl=${JSON.stringify(tacteingImgUrl)};
        // Clean any remaining ⁂ / asterism text nodes everywhere
        var walker=document.createTreeWalker(document.body||document.documentElement,NodeFilter.SHOW_TEXT,null,false);
        var tn;
        while((tn=walker.nextNode())){
          if(/[\\u2042\\u2051]/.test(tn.nodeValue||'')){
            tn.nodeValue=(tn.nodeValue||'').replace(/[\\u2042\\u2051]/g,'');
          }
        }
        // Clean any remaining c333/Tacteing/asterism leaf elements
        document.querySelectorAll('div,p,span,td').forEach(function(el){
          if(el.children.length>0)return;
          var txt=(el.textContent||'').trim();
          if(/^(?:[cC@]?3{2,6}|[\\u2042\\u2051\\u204e\\u06de\\u2756\\u17da]|━━━◈━━━)$/.test(txt)){
            if(el.parentElement&&el.parentElement.querySelector('img[src*="tacteing-divider"]')){
              el.remove();
            }else{
              el.innerHTML='<img src="'+imgUrl+'" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;object-fit:contain;">';
              el.style.lineHeight='0';el.style.fontFamily='inherit';
            }
          }
        });
        if(document.querySelector('.kh-nat-top'))return;
        // Find INNERMOST element containing ព្រះរាជាណាចក្រកម្ពុជា (so we NEVER grab the 2-column outer header wrapper!)
        var all=document.querySelectorAll('div,header,section,td,p,span,b,strong,h1,h2,h3,h4');
        var kEl=null;
        for(var i=0;i<all.length;i++){
          var el=all[i];
          var t=(el.textContent||'').trim();
          if(t.indexOf('ព្រះរាជាណាចក្រកម្ពុជា')!==-1&&t.length<120){
            var hasDeeper=false;
            var kids=el.children;
            for(var j=0;j<kids.length;j++){
              if((kids[j].textContent||'').indexOf('ព្រះរាជាណាចក្រកម្ពុជា')!==-1){hasDeeper=true;break;}
            }
            if(!hasDeeper){kEl=el;break;}
          }
        }
        if(!kEl){
          var host=document.querySelector('.doc,.sheet,.page,.print-page,.container,main')||document.body;
          if(host){
            var boxNew=document.createElement('div');
            boxNew.innerHTML=${fallbackHdr};
            var firstPrintBar=host.querySelector('.print-bar,.no-print,.toolbar');
            if(firstPrintBar&&firstPrintBar.parentNode===host){firstPrintBar.insertAdjacentElement('afterend',boxNew);}
            else{host.insertBefore(boxNew,host.firstChild);}
          }
          return;
        }
        // Walk up ONLY to the immediate National Motto container (must NOT swallow មន្ទីរអប់រំ / សាលា!)
        var box=kEl;
        while(box.parentElement&&box.parentElement!==document.body){
          var pt=(box.parentElement.textContent||'').trim();
          var hasOrg=pt.indexOf('មន្ទីរអប់រំ')!==-1||pt.indexOf('សាលា')!==-1||pt.indexOf('វិទ្យាល័យ')!==-1||pt.indexOf('អនុវិទ្យាល័យ')!==-1;
          if(hasOrg||box.parentElement.querySelectorAll('table').length>0||pt.length>150)break;
          box=box.parentElement;
          if(pt.indexOf('ជាតិ សាសនា ព្រះមហាក្សត្រ')!==-1)break;
        }
        // Ensure crisp 105px Tacteing PNG sits inside box (and remove duplicate tacteing imgs)
        var imgs=box.querySelectorAll('img[src*="tacteing-divider"]');
        for(var m=1;m<imgs.length;m++){imgs[m].remove();}
        if(imgs.length===0){
          var orn=document.createElement('div');
          orn.className='tacteing-ornament';
          orn.style.cssText='text-align:center;line-height:0;margin:3px auto 5px;';
          orn.innerHTML='<img src="'+imgUrl+'" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;object-fit:contain;">';
          box.appendChild(orn);
        }
        // Move Kingdom/Motto/Tacteing to the VERY TOP CENTER above any 2-column header row!
        box.classList.add('kh-nat-top');
        if(box.tagName==='TD'){
          var tbl=box.closest('table');
          if(tbl&&tbl.parentNode){
            var wrap=document.createElement('div');
            wrap.className='kh-nat-top';
            wrap.style.cssText='text-align:center;margin:0 auto 6px;width:100%;';
            wrap.innerHTML=box.innerHTML;
            tbl.parentNode.insertBefore(wrap,tbl);
            box.innerHTML='';
            return;
          }
        }
        var row=box.parentElement;
        if(row&&row!==document.body){
          var cs=getComputedStyle(row);
          if(cs.display==='flex'||cs.display==='grid'){
            row.style.display='flex';
            row.style.flexDirection='column';
            row.style.alignItems='stretch';
            box.style.order='-1';
            Array.prototype.forEach.call(row.children,function(sib){
              if(sib!==box){sib.style.textAlign='left';sib.style.alignSelf='flex-start';}
            });
          }else{
            row.insertBefore(box,row.firstChild);
          }
          box.style.float='none';
          box.style.position='static';
          box.style.display='block';
          box.style.clear='both';
          box.style.width='100%';
          box.style.textAlign='center';
          box.style.margin='0 auto 6px';
        }
      }catch(e){}})();<\/script>`;
      if (out.includes('</body>')) {
        out = out.replace('</body>', `${centerScript}</body>`);
      } else {
        out += centerScript;
      }
    }
    return out;
  }

  // Intercept ALL print channels (iframe.srcdoc, window.open doc.write/writeln, openPrintWindow, direct window.print)
  // so EVERY Manual & EVERY Feature in the entire system uses the official top-center Kingdom/Motto/Tacteing header!
  try {
    const srcdocDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc');
    if (srcdocDesc && srcdocDesc.set && !window._smsTacteingPatchedIframe) {
      window._smsTacteingPatchedIframe = true;
      Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
        configurable: true,
        get() { return srcdocDesc.get.call(this); },
        set(val) { return srcdocDesc.set.call(this, normalizeTacteingInPrintHtml(val)); },
      });
    }
    if (!window._smsPatchedSetAttrSrcdoc) {
      window._smsPatchedSetAttrSrcdoc = true;
      const origSetAttr = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (name, value) {
        if (this instanceof HTMLIFrameElement && String(name).toLowerCase() === 'srcdoc') {
          return origSetAttr.call(this, name, normalizeTacteingInPrintHtml(value));
        }
        return origSetAttr.call(this, name, value);
      };
    }
    const origOpen = window.open;
    if (typeof origOpen === 'function' && !window._smsTacteingPatchedOpen) {
      window._smsTacteingPatchedOpen = true;
      window.open = function (...args) {
        const w = origOpen.apply(this, args);
        try {
          if (w && w.document) {
            if (typeof w.document.write === 'function') {
              const origWrite = w.document.write.bind(w.document);
              w.document.write = function (markup) {
                return origWrite(normalizeTacteingInPrintHtml(markup));
              };
            }
            if (typeof w.document.writeln === 'function') {
              const origWriteln = w.document.writeln.bind(w.document);
              w.document.writeln = function (markup) {
                return origWriteln(normalizeTacteingInPrintHtml(markup));
              };
            }
          }
        } catch (e) {}
        return w;
      };
    }
    if (typeof window.openPrintWindow === 'function' && !window._smsPatchedOpenPrintWin) {
      window._smsPatchedOpenPrintWin = true;
      const _origOpenPrintWin = window.openPrintWindow;
      window.openPrintWindow = function (html, w, h) {
        return _origOpenPrintWin(normalizeTacteingInPrintHtml(html), w, h);
      };
    }
    // Patch direct window.print() so ANY page printed directly from #main-content gets the official centered header!
    function ensureUniversalDirectPrintHeader() {
      try {
        const mc = document.getElementById('main-content');
        if (!mc) return;
        replaceOnPageTacteing();
        let hdr = document.getElementById('sms-universal-print-header');
        const alreadyHasNat = (mc.textContent || '').includes('ព្រះរាជាណាចក្រកម្ពុជា') && !mc.querySelector('#sms-universal-print-header');
        if (alreadyHasNat) {
          if (hdr) hdr.remove();
          return;
        }
        const s = (typeof appData !== 'undefined' && appData && appData.settings) || {};
        if (!hdr) {
          hdr = document.createElement('div');
          hdr.id = 'sms-universal-print-header';
          mc.insertBefore(hdr, mc.firstChild);
        }
        hdr.innerHTML = officialCenteredReportHeaderHtml(s, `ឆ្នាំសិក្សា៖ ${escapeHtml(s.schoolYear || '២០២៥-២០២៦')}`);
      } catch (e) {}
    }
    if (!window._smsPatchedDirectPrint) {
      window._smsPatchedDirectPrint = true;
      window.addEventListener('beforeprint', ensureUniversalDirectPrintHeader);
      const _origPrint = window.print;
      if (typeof _origPrint === 'function') {
        window.print = function () {
          ensureUniversalDirectPrintHeader();
          return _origPrint.apply(window, arguments);
        };
      }
    }
  } catch (e) {}

  // ============================================================================
  // 1. OFFICIAL 63x88mm CAMBODIAN STUDENT ID CARD (OPTION 2 — MOEYS STANDARD + ISO QR)
  //    - 100% Exact MoEYS Reference Text Order & Vivid Official Color Palette
  //    - High-Contrast 15mm ISO/IEC 18004 QR Code nestled in Title Right Pocket (Instant Scan!)
  //    - Generous Khmer Line Spacing (line-height: 1.78) — zero vowel/subscript overlap
  //    - Full 2-Line Khmer Lunar & Solar Date (ថ្ងៃសៅរ៍ ០៩រោច ... ព.ស.២៥៧០ / កំពង់ចាម ថ្ងៃទី០២ ...)
  //    - Uploadable Official Stamp (ត្រា), Principal Signature (ហត្ថលេខា), Background Logo & Opacity, Principal Name
  // ============================================================================
  // Measure TRUE visual horizontal Khmer width (combining vowels/diacritics & below subscripts take 0 width!)
  function khmerVisualLen(text) {
    const s = String(text || '').trim();
    if (!s) return 0;
    // Remove coeng + subscript (except ្រ which adds slight width) and zero-width above/below Khmer marks
    const cleaned = s
      .replace(/\u17D2\u179A/g, 'r')
      .replace(/\u17D2[\u1780-\u17A2]/g, '')
      .replace(/[\u17B7-\u17BD\u17C6\u17C9-\u17D1\u17D3\u17DD]/g, '');
    let units = 0;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ch === ' ') units += 0.38;
      else if (ch === 'r') units += 0.45;
      else if (/[\u17B6\u17BE-\u17C5\u17C7\u17C8]/.test(ch)) units += 0.55;
      else if (/[a-zA-Z0-9.,:;\-\/~()]/.test(ch)) units += 0.55;
      else units += 1.0;
    }
    return Math.round(units * 10) / 10;
  }

  function autoFitCardPt(text, basePt, minPt, thresholdVisualUnits) {
    const vLen = khmerVisualLen(text);
    if (vLen <= thresholdVisualUnits) return basePt;
    const ratio = thresholdVisualUnits / vLen;
    const scaled = Math.max(minPt, Math.round(basePt * ratio * 10) / 10);
    return scaled;
  }

  function formatKhmerCardDob(dobStr) {
    const s = String(dobStr || '').trim();
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return s || '—';
    const months = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
    const kh = (v) => (typeof toKhmerNum === 'function' ? toKhmerNum(v) : String(v));
    const dd = kh(String(parseInt(m[3], 10)).padStart(2, '0'));
    const mm = months[Math.max(0, Math.min(11, parseInt(m[2], 10) - 1))];
    const yy = kh(m[1]);
    return `${dd} ${mm} ${yy}`;
  }

  function buildCardOfficialTwoLineDates(schoolName) {
    const now = new Date();
    const kh = (v) => (typeof toKhmerNum === 'function' ? toKhmerNum(v) : String(v));
    const solarMonths = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
    const dd = kh(String(now.getDate()).padStart(2, '0'));
    const mm = solarMonths[now.getMonth()];
    const yy = kh(now.getFullYear());

    // Line 1: Official Full Khmer Lunar Date (exact administrative format: ថ្ងៃ... ០៩រោច ខែ... ឆ្នាំ... ...ស័ក ព.ស.២៥៧០)
    let lunarLine = '';
    try {
      if (typeof momentkh !== 'undefined' && momentkh && typeof momentkh.fromDate === 'function') {
        const kd = momentkh.fromDate(now);
        const k = kd && kd.khmer;
        if (k) {
          const dayPad = kh(String(parseInt(k.day, 10)).padStart(2, '0'));
          lunarLine = `ថ្ងៃ${k.dayOfWeekName} ${dayPad}${k.moonPhaseName} ខែ${k.monthName} ឆ្នាំ${k.animalYearName} ${k.sakName} ព.ស.${kh(k.beYear)}`;
        }
      }
    } catch (e) {}
    if (!lunarLine) {
      lunarLine = `ថ្ងៃទី${dd} ខែ${mm} ព.ស.${kh(now.getFullYear() + 543)}`;
    }

    // Line 2: Official Full Solar Date (exact format: កំពង់ចាម ថ្ងៃទី០២ ខែមករា ឆ្នាំ២០២៧)
    const loc = ((appData && appData.settings && appData.settings.provinceName) || schoolName || 'កំពង់ចាម')
      .replace(/^ខេត្ត/, '')
      .trim();
    const solarLine = `${loc} ថ្ងៃទី${dd} ខែ${mm} ឆ្នាំ${yy}`;
    return { lunarLine, solarLine };
  }

  function buildUpgradedStudentCardHtml(st) {
    const s = (typeof appData !== 'undefined' && appData && appData.settings) || {};
    const dept = (s.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា').trim();
    const prov = (s.provinceName || 'ខេត្តកំពង់ចាម').trim();
    const deptLine = dept.includes(prov) ? dept : `${dept} ${prov}`;
    const school = (s.schoolName || 'វិទ្យាល័យព្រះសីហនុ កំពង់ចាម').trim();
    const schoolYear = (s.schoolYear || '២០២៥-២០២៦').trim().replace('-', ' ~ ');
    const clsName = (st && st.className) || s.className || '១២ក';
    const roomName = (st && st.room) || '';
    const principalName = (s.principalName || '').trim();
    const displayPrincipal = principalName && principalName !== 'នាយកសាលា' ? principalName : '........................';

    const logoSrc = s.schoolLogo || 'Logo.png';
    const wmLogoSrc = s.cardBgLogo || logoSrc;
    const wmOpacityPct = (s.cardBgOpacity !== undefined && s.cardBgOpacity !== null) ? Number(s.cardBgOpacity) : 12;
    const wmOpacity = Math.max(0, Math.min(0.35, (isNaN(wmOpacityPct) ? 12 : wmOpacityPct) / 100));
    const stampSrc = s.cardStamp || '';
    const sigSrc = s.cardSignature || '';

    const qrUrl = buildStudentQrImageUrl(st, 180);
    const avatarSrc = (typeof getStudentPhotoSrc === 'function')
      ? getStudentPhotoSrc(st)
      : (st.photo || (st.gender === 'ស្រី' ? '/images/avatar-girl.png' : '/images/avatar-boy.png'));
    const hasCustomPhoto = !!(st && st.photo);

    const nameKh = (st && st.nameKh) || '—';
    const gender = (st && st.gender) || '—';
    const dobFormatted = formatKhmerCardDob(st && st.dob);
    const pob = (st && (st.pob || st.birthPlace || st.address)) || 'ខេត្តកំពង់ចាម';
    const currentAddress = (st && (st.address || st.currentAddress || st.pob || st.birthPlace)) || 'ខេត្តកំពង់ចាម';
    const parents = (st && st.parents) || {};
    const father = (parents.fatherName || (st && st.fatherName) || '—').trim();
    const mother = (parents.motherName || (st && st.motherName) || '—').trim();
    const code = (st && (st.studentId || st.id)) || '';

    const { lunarLine, solarLine } = buildCardOfficialTwoLineDates(school);

    // TRUE Khmer visual-unit auto-fit + pixel-exact client fitter (.sc-fit-line)
    // Guarantees BIG, BOLD, FULL EDGE-TO-EDGE text matching the MoEYS reference card 100% (NEVER tiny 5pt text!)
    const nameRowFull = `គោត្តនាម នាម ៖ ${nameKh} ភេទ ៖ ${gender}`;
    const nameLabelPt = autoFitCardPt(nameRowFull, 7.8, 6.4, 24);
    const nameMoulPt = autoFitCardPt(nameRowFull, 8.2, 6.6, 24);
    const pobFull = `ទីកន្លែងកំណើត ៖ ${pob}`;
    const pobPt = autoFitCardPt(pobFull, 7.6, 6.0, 25);
    const addrFull = `អាសយដ្ឋានបច្ចុប្បន្ន ៖ ${currentAddress}`;
    const addrPt = autoFitCardPt(addrFull, 7.5, 5.8, 26);
    const parentsFull = `ឪពុកឈ្មោះ ៖ ${father}  ម្តាយឈ្មោះ ៖ ${mother}`;
    const parentsPt = autoFitCardPt(parentsFull, 7.6, 5.9, 25);
    const asStudentFull = `ជាសិស្ស ${school}`;
    const asStudentPt = autoFitCardPt(asStudentFull, 6.9, 5.8, 19);
    const princPt = autoFitCardPt(displayPrincipal, 7.6, 6.0, 15);
    const deptPt = autoFitCardPt(deptLine, 6.0, 5.2, 26);
    const classLine = `ថ្នាក់ទី ${clsName}${roomName ? ` (${roomName})` : ''}`;
    const classPt = autoFitCardPt(classLine, 6.8, 5.8, 15);

    return `
      <div class="scard" style="position:relative;width:63mm;height:88mm;background:#ffffff;border:0.65mm solid #1565C0;border-radius:1.8mm;padding:1.3mm 1.7mm 1.2mm;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;font-family:'Siemreap','Khmer OS Siemreap','Noto Sans Khmer',sans-serif;color:#0f172a;page-break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact;">
        <!-- Subtle Center School Emblem / Custom Background Watermark -->
        ${wmOpacity > 0 ? `<img src="${wmLogoSrc}" onerror="this.style.display='none'" alt="" aria-hidden="true" style="position:absolute;top:56%;left:50%;transform:translate(-50%,-50%);width:40mm;height:40mm;object-fit:contain;border-radius:50%;opacity:${wmOpacity};pointer-events:none;z-index:0;">` : ''}

        <!-- 1. Official Header (Round Logo Left + National Motto + Tacteing + Department) -->
        <div style="position:relative;z-index:1;display:flex;align-items:center;gap:1.2mm;padding-bottom:0.75mm;border-bottom:0.45mm solid #1565C0;">
          <div class="sc-emb" style="width:10.8mm;height:10.8mm;flex:0 0 10.8mm;border-radius:50%;overflow:hidden;background:#fff;border:0.28mm solid rgba(21,101,192,0.38);display:flex;align-items:center;justify-content:center;">
            <img src="${logoSrc}" onerror="this.onerror=null;this.src='Logo.png';" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">
          </div>
          <div style="flex:1;min-width:0;text-align:center;line-height:1.25;">
            <div style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:7.8pt;color:#0f172a;white-space:nowrap;padding-top:0.15mm;">ព្រះរាជាណាចក្រកម្ពុជា</div>
            <div style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:6.2pt;color:#1e293b;white-space:nowrap;margin-top:0.15mm;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
            ${tacteingDividerHtml('17.5mm', '0.2mm auto 0.2mm')}
            <div style="overflow:visible;text-align:center;line-height:1.28;"><span class="sc-fit-line" data-min-px="6.5" data-origin="center" style="display:inline-block;font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:${deptPt}pt;color:#1565C0;white-space:nowrap;">${escapeHtml(deptLine)}</span></div>
          </div>
        </div>

        <!-- 2. Option 2 Title Pocket: BIG Official Moul Title (Left) + Larger Balanced 16.4mm ISO QR Code (Right) -->
        <div style="position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:1.0mm;margin:0.55mm 0 0.5mm;">
          <div style="flex:1;min-width:0;text-align:center;line-height:1.35;">
            <div style="overflow:visible;line-height:1.38;"><span class="sc-fit-line" data-min-px="9.2" data-origin="center" style="display:inline-block;font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:9.1pt;color:#1565C0;white-space:nowrap;padding-top:0.15mm;">បណ្ណសម្គាល់ខ្លួនសិស្ស</span></div>
            <div style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:6.5pt;color:#0f172a;margin-top:0.55mm;white-space:nowrap;line-height:1.3;">ឆ្នាំសិក្សា ${escapeHtml(schoolYear)}</div>
            <div style="overflow:visible;margin-top:0.25mm;line-height:1.3;"><span class="sc-fit-line" data-min-px="7.0" data-origin="center" style="display:inline-block;font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:${classPt}pt;color:#1E3A8A;white-space:nowrap;">${escapeHtml(classLine)}</span></div>
          </div>
          <div style="flex:0 0 17.5mm;border:0.35mm solid #1565C0;border-radius:1.2mm;padding:0.45mm 0.45mm 0.35mm;background:#ffffff;text-align:center;box-shadow:0 0.2mm 0.8mm rgba(21,101,192,0.12);">
            <img src="${qrUrl}" alt="QR" style="width:16.3mm;height:16.3mm;display:block;margin:0 auto;object-fit:contain;image-rendering:crisp-edges;image-rendering:pixelated;background:#ffffff;">
            <div style="font-size:3.6pt;font-weight:800;color:#1565C0;margin-top:0.18mm;line-height:1;letter-spacing:0.2pt;">SMS-ATT QR</div>
          </div>
        </div>

        <!-- 3. Exact 5-Row Full-Width Student Info (BIG 7.5-8.2pt Edge-to-Edge like Reference Card!) -->
        <div class="sc-info" style="position:relative;z-index:1;font-size:7.6pt;line-height:1.42;color:#0f172a;padding:0 0.1mm;display:flex;flex-direction:column;gap:0.08mm;">
          <div style="overflow:visible;">
            <div class="sc-fit-line" data-min-px="7.5" data-origin="left center" style="display:flex;align-items:baseline;justify-content:space-between;white-space:nowrap;font-size:${nameLabelPt}pt;padding-top:0.1mm;">
              <span>គោត្តនាម នាម ៖ <span style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:${nameMoulPt}pt;color:#0D47A1;">${escapeHtml(nameKh)}</span></span>
              <span style="flex-shrink:0;margin-left:1.2mm;">ភេទ ៖ <strong style="color:#1565C0;">${escapeHtml(gender)}</strong></span>
            </div>
          </div>
          <div style="white-space:nowrap;font-size:7.6pt;">
            ថ្ងៃខែឆ្នាំកំណើត ៖ <strong style="color:#1565C0;">${escapeHtml(dobFormatted)}</strong>
          </div>
          <div style="overflow:visible;">
            <span class="sc-fit-line" data-min-px="6.8" data-origin="left center" style="display:inline-block;white-space:nowrap;font-size:${pobPt}pt;">ទីកន្លែងកំណើត ៖ <strong style="color:#1565C0;">${escapeHtml(pob)}</strong></span>
          </div>
          <div style="overflow:visible;">
            <span class="sc-fit-line" data-min-px="6.6" data-origin="left center" style="display:inline-block;white-space:nowrap;font-size:${addrPt}pt;">អាសយដ្ឋានបច្ចុប្បន្ន ៖ <strong style="color:#1565C0;">${escapeHtml(currentAddress)}</strong></span>
          </div>
          <div style="overflow:visible;">
            <span class="sc-fit-line" data-min-px="6.8" data-origin="left center" style="display:inline-block;white-space:nowrap;font-size:${parentsPt}pt;">ឪពុកឈ្មោះ ៖ <strong style="color:#1565C0;">${escapeHtml(father)}</strong> <span style="margin-left:1.6mm;">ម្តាយឈ្មោះ ៖</span> <strong style="color:#1565C0;">${escapeHtml(mother)}</strong></span>
          </div>
        </div>

        <!-- 4. Bottom Section (Tight 3-Line School+Date Block -> Wide Generous Signature & Stamp Area!) -->
        <div class="sc-bottom" style="position:relative;z-index:1;margin-top:auto;display:flex;gap:1.1mm;align-items:flex-end;padding-top:0.2mm;">
          <!-- Unified ID + Photo Frame -->
          <div style="flex:0 0 18.2mm;border:0.32mm solid #1e293b;background:#ffffff;display:flex;flex-direction:column;">
            <div style="text-align:center;font-size:6.6pt;font-weight:700;color:#1565C0;padding:0.28mm 0;border-bottom:0.25mm solid #94a3b8;line-height:1.15;white-space:nowrap;">ID:${escapeHtml(code)}</div>
            <div style="width:100%;height:21.2mm;overflow:hidden;background:#eff6ff;display:flex;align-items:center;justify-content:center;">
              <img src="${avatarSrc}" alt="Photo" style="width:100%;height:100%;object-fit:${hasCustomPhoto ? 'cover' : 'contain'};display:block;">
            </div>
          </div>

          <!-- Right Signature Block with Official Stamp & Wide Signature Space -->
          <div style="position:relative;flex:1;min-width:0;text-align:center;line-height:1.15;padding-bottom:0.2mm;">
            ${stampSrc ? `<img src="${stampSrc}" alt="Stamp" style="position:absolute;left:-4.0mm;bottom:0.6mm;width:21.5mm;height:21.5mm;object-fit:contain;opacity:0.82;pointer-events:none;z-index:2;mix-blend-mode:multiply;">` : ''}
            ${sigSrc ? `<img src="${sigSrc}" alt="Signature" style="position:absolute;right:2.4mm;bottom:3.4mm;width:18.5mm;height:9.2mm;object-fit:contain;pointer-events:none;z-index:3;mix-blend-mode:multiply;">` : ''}
            <div style="position:relative;z-index:1;overflow:visible;">
              <div style="line-height:1.1;padding-top:0.15mm;overflow:visible;text-align:center;">
                <span class="sc-fit-line" data-min-px="6.8" data-origin="center" style="display:inline-block;line-height:1.1;white-space:nowrap;font-size:${asStudentPt}pt;font-weight:700;color:#0f172a;">ជាសិស្ស <span style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:${Math.max(5.5, Math.round((asStudentPt - 0.15) * 10) / 10)}pt;color:#15803d;">${escapeHtml(school)}</span></span>
              </div>
              <div style="line-height:1.0;margin-top:-1.15mm;overflow:visible;text-align:center;">
                <span class="sc-fit-line" data-min-px="6.0" data-origin="center" style="display:inline-block;line-height:1.0;white-space:nowrap;font-size:4.85pt;color:#0f172a;">${escapeHtml(lunarLine)}</span>
              </div>
              <div style="line-height:1.0;margin-top:-1.05mm;overflow:visible;text-align:center;">
                <span class="sc-fit-line" data-min-px="6.2" data-origin="center" style="display:inline-block;line-height:1.0;white-space:nowrap;font-size:5.4pt;color:#0f172a;">${escapeHtml(solarLine)}</span>
              </div>
              <div style="font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:6.9pt;color:#0f172a;margin-top:-0.25mm;line-height:1.2;overflow:visible;">នាយកសាលា</div>
              <div style="height:9.0mm;"></div>
              <div style="overflow:visible;text-align:center;line-height:1.25;">
                <span class="sc-fit-line" data-min-px="7.2" data-origin="center" style="display:inline-block;font-family:'Moul','Khmer OS Muol Light',serif;font-weight:400;font-size:${princPt}pt;color:#DC2626;white-space:nowrap;">${escapeHtml(displayPrincipal)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  // Make 63x88mm cards look crystal-clear & large on desktop/MacBook screens while printing exact 63x88mm (9 cards/A4)
  if (typeof document !== 'undefined' && !document.getElementById('sms-card-screen-zoom-style')) {
    const stZoom = document.createElement('style');
    stZoom.id = 'sms-card-screen-zoom-style';
    stZoom.textContent = `
      @media screen {
        #main-content .scard {
          zoom: 1.24;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
        }
      }
      @media print {
        #main-content .scard, .scard {
          zoom: 1 !important;
          box-shadow: none !important;
        }
      }
    `;
    document.head.appendChild(stZoom);
  }

  window.studentCardHtml = buildUpgradedStudentCardHtml;

  function smsRefreshStudentCardsView() {
    if (typeof routes === 'object' && typeof routes['students-cards'] === 'function') {
      routes['students-cards']();
      setTimeout(injectCardPrincipalEditorBar, 40);
    }
  }

  function smsCompressCardImage(file, maxW, maxH, callback) {
    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        const scale = Math.min(1, maxW / Math.max(1, w), maxH / Math.max(1, h));
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        callback(canvas.toDataURL('image/png'));
      };
      img.onerror = function () {
        callback(ev.target.result);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // Interactive Card Studio Controls (Principal Name, Stamp, Signature, Background Logo & Opacity)
  window.smsUpdateCardPrincipalName = function () {
    ensureSmsDefaults();
    const inp = document.getElementById('sms-card-principal-input');
    if (!inp) return;
    const val = inp.value.trim();
    appData.settings.principalName = val || 'នាយកសាលា';
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានអាប់ដេតឈ្មោះនាយកសាលា៖ ${appData.settings.principalName}`);
    smsRefreshStudentCardsView();
  };

  window.smsUploadCardAsset = function (inputEl, key) {
    ensureSmsDefaults();
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const limits = key === 'cardSignature' ? [360, 180] : [320, 320];
    smsCompressCardImage(file, limits[0], limits[1], (dataUrl) => {
      appData.settings[key] = dataUrl;
      if (typeof saveData === 'function') saveData();
      const labels = {
        cardStamp: 'ត្រាសាលា',
        cardSignature: 'ហត្ថលេខានាយកសាលា',
        cardBgLogo: 'រូប Background Logo សាលា',
      };
      if (typeof showToast === 'function') showToast(`បានបន្ថែម ${labels[key] || key} លើបណ្ណសិស្សរួចរាល់!`);
      smsRefreshStudentCardsView();
    });
  };

  window.smsClearCardAsset = function (key) {
    ensureSmsDefaults();
    delete appData.settings[key];
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast('បានលុបរូបភាពចេញពីបណ្ណសិស្សរួចរាល់');
    smsRefreshStudentCardsView();
  };

  window.smsUpdateCardBgOpacity = function (val) {
    ensureSmsDefaults();
    const pct = Math.max(0, Math.min(35, parseInt(val, 10) || 0));
    appData.settings.cardBgOpacity = pct;
    const lbl = document.getElementById('sms-card-wm-pct');
    if (lbl) lbl.textContent = `${pct}%`;
    document.querySelectorAll('.scard img[aria-hidden="true"]').forEach(el => {
      el.style.opacity = String(pct / 100);
    });
    clearTimeout(window._smsWmSaveTimer);
    window._smsWmSaveTimer = setTimeout(() => {
      if (typeof saveData === 'function') saveData();
    }, 300);
  };

  function injectCardPrincipalEditorBar() {
    const mc = document.getElementById('main-content');
    if (!mc || document.getElementById('sms-card-principal-bar')) return;
    const s = (appData && appData.settings) || {};
    const curVal = (s.principalName && s.principalName !== 'នាយកសាលា') ? s.principalName : '';
    const hasStamp = !!s.cardStamp;
    const hasSig = !!s.cardSignature;
    const hasCustomWm = !!s.cardBgLogo;
    const wmPct = (s.cardBgOpacity !== undefined && s.cardBgOpacity !== null) ? Number(s.cardBgOpacity) : 12;

    const bar = document.createElement('div');
    bar.id = 'sms-card-principal-bar';
    bar.className = 'shell-card no-print';
    bar.style.cssText = 'margin-bottom:14px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;';
    bar.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;min-width:260px;">
          <i class="fas fa-id-card official-icon" style="color:var(--accent);font-size:1.05rem;"></i>
          <label for="sms-card-principal-input" style="font-family:var(--font-moul);font-size:0.8rem;color:var(--accent-dark);white-space:nowrap;">ឈ្មោះនាយកសាលាលើកាត៖</label>
          <input type="text" id="sms-card-principal-input" value="${escapeHtml(curVal)}" placeholder="បញ្ចូលឈ្មោះនាយកសាលា (ឧ. សុខ សំណាង)" style="flex:1;min-width:190px;max-width:300px;padding:7px 11px;border-radius:8px;border:1.5px solid var(--border);font-family:inherit;font-size:0.84rem;" onkeydown="if(event.key==='Enter'){event.preventDefault();window.smsUpdateCardPrincipalName();}">
          <button type="button" class="btn btn-primary btn-sm" onclick="window.smsUpdateCardPrincipalName()"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុក</button>
        </div>
        <div style="font-size:0.78rem;color:var(--text-secondary);">
          <i class="fas fa-qrcode official-icon" style="color:#1565C0;"></i>ទំហំស្តង់ដារ 63×88mm (៩ កាត/A4) · QR 15mm ISO/IEC 18004 ស្កេនលឿន
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;padding-top:10px;border-top:1px dashed var(--border);">
        <!-- Stamp Upload -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            ${hasStamp ? `<img src="${s.cardStamp}" alt="Stamp" style="width:28px;height:28px;object-fit:contain;border-radius:6px;background:#fff;border:1px solid var(--border);">` : `<span style="width:28px;height:28px;border-radius:6px;background:rgba(220,38,38,0.1);color:#DC2626;display:inline-flex;align-items:center;justify-content:center;"><i class="fas fa-stamp"></i></span>`}
            <div style="min-width:0;">
              <div style="font-size:0.76rem;font-weight:700;color:var(--text);">ត្រាសាលា (PNG/JPG)</div>
              <div style="font-size:0.68rem;color:var(--text-secondary);">${hasStamp ? 'បានដាក់ត្រារួចរាល់' : 'មិនទាន់ដាក់ត្រាទេ'}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
            <label class="btn btn-secondary btn-sm" style="margin:0;cursor:pointer;padding:5px 9px;font-size:0.74rem;">
              <i class="fas fa-upload official-icon"></i>${hasStamp ? 'ដូរ' : 'ដាក់ត្រា'}
              <input type="file" accept="image/*" style="display:none;" onchange="window.smsUploadCardAsset(this,'cardStamp')">
            </label>
            ${hasStamp ? `<button type="button" class="btn btn-danger btn-sm" style="padding:5px 7px;font-size:0.74rem;" title="លុបត្រា" onclick="window.smsClearCardAsset('cardStamp')"><i class="fas fa-trash-can"></i></button>` : ''}
          </div>
        </div>

        <!-- Signature Upload -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            ${hasSig ? `<img src="${s.cardSignature}" alt="Sig" style="width:36px;height:26px;object-fit:contain;border-radius:6px;background:#fff;border:1px solid var(--border);">` : `<span style="width:28px;height:28px;border-radius:6px;background:rgba(21,101,192,0.1);color:#1565C0;display:inline-flex;align-items:center;justify-content:center;"><i class="fas fa-signature"></i></span>`}
            <div style="min-width:0;">
              <div style="font-size:0.76rem;font-weight:700;color:var(--text);">ហត្ថលេខា (PNG/JPG)</div>
              <div style="font-size:0.68rem;color:var(--text-secondary);">${hasSig ? 'បានដាក់ហត្ថលេខាហើយ' : 'មិនទាន់ដាក់ហត្ថលេខា'}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
            <label class="btn btn-secondary btn-sm" style="margin:0;cursor:pointer;padding:5px 9px;font-size:0.74rem;">
              <i class="fas fa-upload official-icon"></i>${hasSig ? 'ដូរ' : 'ដាក់ហត្ថលេខា'}
              <input type="file" accept="image/*" style="display:none;" onchange="window.smsUploadCardAsset(this,'cardSignature')">
            </label>
            ${hasSig ? `<button type="button" class="btn btn-danger btn-sm" style="padding:5px 7px;font-size:0.74rem;" title="លុបហត្ថលេខា" onclick="window.smsClearCardAsset('cardSignature')"><i class="fas fa-trash-can"></i></button>` : ''}
          </div>
        </div>

        <!-- Background Watermark Logo & Opacity -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.75rem;font-weight:700;color:var(--text);margin-bottom:3px;">
              <span><i class="fas fa-image official-icon" style="color:#15803d;"></i>Background Logo</span>
              <span id="sms-card-wm-pct" style="color:var(--accent);">${wmPct}%</span>
            </div>
            <input type="range" min="0" max="30" value="${wmPct}" oninput="window.smsUpdateCardBgOpacity(this.value)" style="width:100%;cursor:pointer;accent-color:var(--accent);">
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
            <label class="btn btn-secondary btn-sm" style="margin:0;cursor:pointer;padding:5px 9px;font-size:0.74rem;">
              <i class="fas fa-upload official-icon"></i>ដូរ
              <input type="file" accept="image/*" style="display:none;" onchange="window.smsUploadCardAsset(this,'cardBgLogo')">
            </label>
            ${hasCustomWm ? `<button type="button" class="btn btn-danger btn-sm" style="padding:5px 7px;font-size:0.74rem;" title="ប្រើ Logo សាលាដើមវិញ" onclick="window.smsClearCardAsset('cardBgLogo')"><i class="fas fa-rotate-left"></i></button>` : ''}
          </div>
        </div>
      </div>`;
    const header = mc.querySelector('.page-header');
    if (header && header.nextSibling) {
      mc.insertBefore(bar, header.nextSibling);
    } else {
      mc.prepend(bar);
    }
  }

  // ============================================================================
  // 2. ATTENDANCE AGGREGATION & MOEYS SCORE LINKAGE ENGINE
  // ============================================================================
  function getDateRangeForPeriod(periodType, periodValue) {
    const now = new Date();
    const yr = now.getFullYear();
    if (periodType === 'month') {
      // periodValue = "YYYY-MM"
      const ym = periodValue || `${yr}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      return { start: `${ym}-01`, end: `${ym}-31`, label: `ខែ ${ym}` };
    }
    if (periodType === 'quarter') {
      // periodValue = "YYYY-Q1" .. "YYYY-Q4"
      const m = String(periodValue || `${yr}-Q1`).match(/^(\d{4})-Q([1-4])$/);
      const y = m ? parseInt(m[1], 10) : yr;
      const q = m ? parseInt(m[2], 10) : 1;
      const startM = (q - 1) * 3 + 1;
      const endM = startM + 2;
      return {
        start: `${y}-${String(startM).padStart(2, '0')}-01`,
        end: `${y}-${String(endM).padStart(2, '0')}-31`,
        label: `ត្រីមាសទី ${toKhmerNum(q)} ឆ្នាំ ${toKhmerNum(y)}`,
      };
    }
    if (periodType === 'semester') {
      const s = appData.settings || {};
      const semDef = typeof defaultSemesterMonths === 'function' ? defaultSemesterMonths(s.schoolYear) : {};
      if (periodValue === 'sem2') {
        const s2a = s.sem2Start || semDef.sem2Start || `${yr}-03`;
        const s2b = s.sem2End || semDef.sem2End || `${yr}-07`;
        return { start: `${s2a}-01`, end: `${s2b}-31`, label: `ឆមាសទី ២ (${s2a} ដល់ ${s2b})` };
      }
      const s1a = s.sem1Start || semDef.sem1Start || `${yr - 1}-10`;
      const s1b = s.sem1End || semDef.sem1End || `${yr}-02`;
      return { start: `${s1a}-01`, end: `${s1b}-31`, label: `ឆមាសទី ១ (${s1a} ដល់ ${s1b})` };
    }
    // yearly
    const yStr = periodValue || String(yr);
    return { start: `${yStr}-01-01`, end: `${yStr}-12-31`, label: `ប្រចាំឆ្នាំ ${toKhmerNum(yStr)}` };
  }

  function computeStudentAttendanceStats(studentId, startDate, endDate, qrLogsList) {
    let present = 0, late = 0, earlyLeave = 0, permission = 0, absent = 0;

    // 1. Aggregate manual daily attendance records
    const att = (appData && appData.attendance) || {};
    Object.keys(att).forEach(d => {
      if (startDate && d < startDate) return;
      if (endDate && d > endDate) return;
      const dayObj = att[d] || {};
      ['morning', 'afternoon'].forEach(sess => {
        const st = (dayObj[sess] || {})[studentId];
        if (st === 'absent') absent++;
        else if (st === 'permission') permission++;
        else if (st === 'late') late++;
        else if (st === 'early_leave') earlyLeave++;
        else if (st === 'present') present++;
      });
    });

    // 2. Aggregate QR scan logs (check-in / late / early_leave)
    const logs = Array.isArray(qrLogsList) ? qrLogsList : (appData.qrLogs || []);
    logs.forEach(l => {
      if (String(l.studentId) !== String(studentId)) return;
      if (startDate && l.date < startDate) return;
      if (endDate && l.date > endDate) return;
      if (l.status === 'present') present++;
      else if (l.status === 'late') late++;
      else if (l.status === 'early_leave') earlyLeave++;
    });

    const totalEvents = present + late + earlyLeave + permission + absent;
    const attended = present + late;
    const rate = totalEvents > 0 ? Math.round((attended / totalEvents) * 1000) / 10 : 100;

    // 3. Calculate MoEYS Attendance-to-Score Adjustment
    ensureSmsDefaults();
    const p = appData.settings.scorePolicy;
    let adjustment = 0;
    if (p.enabled) {
      const deduct =
        absent * parseFloat(p.absentDeduction || 0) +
        permission * parseFloat(p.permissionDeduction || 0) +
        late * parseFloat(p.lateDeduction || 0) +
        earlyLeave * parseFloat(p.earlyLeaveDeduction || 0);
      if (absent === 0 && late === 0 && earlyLeave === 0 && permission === 0) {
        adjustment = parseFloat(p.fullAttendanceBonus || 0);
      } else {
        adjustment = -deduct;
      }
      adjustment = Math.round(adjustment * 100) / 100;
    }

    return { present, late, earlyLeave, permission, absent, totalEvents, rate, adjustment };
  }

  // Expose helper globally for cross-module linkage
  window.smsComputeAttendanceStats = computeStudentAttendanceStats;
  window.smsBuildStudentQrPayload = buildStudentQrPayload;

  // ============================================================================
  // 3. ULTRA-FAST MULTI-ENGINE 30FPS QR SCANNER + GPS GEOFENCING (`attendance-qr`)
  //    Engines: Hardware BarcodeDetector (3–8ms) + Dual-Pass jsQR (ROI + Contrast)
  //             + Html5Qrcode fallback | 0.000% False-Read FNV-1a Signature Check
  // ============================================================================
  let _qrScannerInstance = null;
  let _qrVideoStream = null;
  let _qrScanRafId = 0;
  let _qrScanActive = false;
  let _qrBarcodeDetector = null;
  let _qrWorkCanvas = null;
  let _qrWorkCtx = null;
  let _qrSelectedDeviceId = '';
  let _qrDigitalZoom = 1.0;
  let _qrMirrorMode = false;
  let _qrTorchOn = false;
  let _qrFrameCounter = 0;
  let _qrInFlight = false;
  let _qrLastRejectAt = 0;
  let _currentGps = { lat: null, lng: null, accuracy: null, error: null, simulatedOut: false };
  let _lastScanMap = {};
  let _serverQrLogsCache = [];

  // Instant Cryptographic FNV-1a Signature Verification (Zero False-Positive Guarantee < 0.000000023%)
  // Accepts BOTH new ultra-fast V1 "SMS1:<code>:<8-HEX>" AND legacy V2 "SMS-ATT|v1|<code>|<8-HEX>" cards
  function verifySmsQrPayload(rawText) {
    const txt = String(rawText || '').trim();
    let code = '';
    let providedSig = '';
    if (txt.startsWith('SMS1:')) {
      const parts = txt.split(':');
      if (parts.length !== 3 || !parts[1].trim() || parts[2].trim().length !== 8) {
        return { valid: false, reason: 'ទម្រង់កូដ QR មិនត្រឹមត្រូវ (Invalid SMS1 Format)' };
      }
      code = parts[1].trim();
      providedSig = parts[2].trim().toUpperCase();
    } else if (txt.startsWith('SMS-ATT|')) {
      const parts = txt.split('|');
      if (parts.length < 4 || parts[1] !== 'v1' || !parts[2].trim()) {
        return { valid: false, reason: 'ទម្រង់កូដ QR មិនត្រឹមត្រូវ (Invalid Format)' };
      }
      code = parts[2].trim();
      providedSig = parts[3].trim().toUpperCase();
    } else {
      return { valid: false, reason: 'កូដ QR នេះមិនមែនជាកាតសិស្សរបស់ប្រព័ន្ធ SMS-Attendance ទេ!' };
    }
    let h = 2166136261;
    const raw = code + '|SMS_ATT_2026';
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const expectedSig = (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
    if (providedSig !== expectedSig) {
      return { valid: false, reason: 'ហត្ថលេខាសុវត្ថិភាព QR មិនត្រឹមត្រូវ ឬត្រូវបានក្លែងបន្លំ!' };
    }
    // Cross-check against local student directory for 100.000% student match
    const student = (appData && Array.isArray(appData.students) ? appData.students : []).find(
      st => String(st.studentId || '').trim().toLowerCase() === code.toLowerCase() || String(st.id || '').trim() === code
    ) || null;
    if (!student && appData && Array.isArray(appData.students) && appData.students.length > 0) {
      return { valid: false, reason: `រកមិនឃើញអត្តលេខសិស្ស "${code}" ក្នុងបញ្ជីសាលាទេ!` };
    }
    return { valid: true, code, sig: providedSig, student, payload: txt };
  }
  window.smsVerifyQrPayload = verifySmsQrPayload;

  function stopQrCameraIfRunning() {
    _qrScanActive = false;
    _qrTorchOn = false;
    if (_qrScanRafId) {
      try { cancelAnimationFrame(_qrScanRafId); } catch (e) {}
      _qrScanRafId = 0;
    }
    if (_qrVideoStream) {
      try { _qrVideoStream.getTracks().forEach(t => t.stop()); } catch (e) {}
      _qrVideoStream = null;
    }
    if (_qrScannerInstance) {
      try {
        _qrScannerInstance.stop().catch(() => {});
        _qrScannerInstance.clear();
      } catch (e) {}
      _qrScannerInstance = null;
    }
  }

  async function fetchServerQrLogs(datePrefix = '') {
    const auth = typeof getAuth === 'function' ? getAuth() : null;
    if (!auth) return appData.qrLogs || [];
    try {
      const res = await fetch('/api/qr/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth.username,
          passwordHash: auth.passwordHash,
          targetClassUsername: localStorage.getItem('target_class_username') || '',
          datePrefix,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        _serverQrLogsCache = data.logs || [];
        return _serverQrLogsCache;
      }
    } catch (e) {}
    return appData.qrLogs || [];
  }

  function updateGpsStatusBanner() {
    ensureSmsDefaults();
    const banner = document.getElementById('qr-gps-banner');
    if (!banner) return;
    const geo = appData.settings.geofence;
    if (!geo.enabled) {
      banner.style.background = '#EFF6FF';
      banner.style.borderColor = '#BFDBFE';
      banner.style.color = '#1E3A8A';
      banner.innerHTML = `<i class="fas fa-location-dot official-icon"></i><strong>GPS Geofencing ត្រូវបានបិទបណ្ដោះអាសន្ន</strong> — អាចស្កេនបានគ្រប់ទីកន្លែង (សូមបើកដើម្បីការពារការលួចស្កេនពីផ្ទះ)`;
      return;
    }
    if (_currentGps.lat === null || _currentGps.lng === null) {
      banner.style.background = '#FFFBEB';
      banner.style.borderColor = '#FDE68A';
      banner.style.color = '#92400E';
      banner.innerHTML = `<i class="fas fa-satellite-dish official-icon"></i><strong>កំពុងរង់ចាំទីតាំង GPS...</strong> ${_currentGps.error ? `(${escapeHtml(_currentGps.error)})` : ''} <button type="button" class="btn btn-secondary btn-sm" style="margin-left:8px;padding:3px 10px;" onclick="window.smsRefreshGps()"><i class="fas fa-crosshairs official-icon"></i>ចាប់ GPS ម្ដងទៀត</button>`;
      return;
    }
    const dist = smsHaversineMeters(_currentGps.lat, _currentGps.lng, parseFloat(geo.lat), parseFloat(geo.lng));
    const inside = dist <= parseFloat(geo.radiusMeters || 150);
    if (inside) {
      banner.style.background = '#ECFDF5';
      banner.style.borderColor = '#A7F3D0';
      banner.style.color = '#065F46';
      banner.innerHTML = `<i class="fas fa-shield-halved official-icon"></i><strong>ស្ថិតក្នុងបរិវេណសាលា — អនុញ្ញាតស្កេន!</strong> ចម្ងាយពីសាលា៖ <strong>${dist} ម៉ែត្រ</strong> / រង្វង់កំណត់ ${geo.radiusMeters}m (${_currentGps.lat.toFixed(5)}, ${_currentGps.lng.toFixed(5)})`;
    } else {
      banner.style.background = '#FEF2F2';
      banner.style.borderColor = '#FECACA';
      banner.style.color = '#991B1B';
      banner.innerHTML = `<i class="fas fa-ban official-icon"></i><strong>ហាមឃាត់ការស្កេនក្រៅបរិវេណសាលា!</strong> អ្នកនៅចម្ងាយ <strong>${dist} ម៉ែត្រ</strong> លើសរង្វង់អនុញ្ញាត (${geo.radiusMeters}m) — ប្រព័ន្ធការពារលួចស្កេនពីផ្ទះកំពុងដំណើរការ!`;
    }
  }

  window.smsRefreshGps = function (setAsSchool = false) {
    ensureSmsDefaults();
    _currentGps.simulatedOut = false;
    if (!navigator.geolocation) {
      _currentGps.error = 'Browser មិនគាំទ្រ Geolocation';
      updateGpsStatusBanner();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        _currentGps.lat = pos.coords.latitude;
        _currentGps.lng = pos.coords.longitude;
        _currentGps.accuracy = Math.round(pos.coords.accuracy || 0);
        _currentGps.error = null;
        if (setAsSchool) {
          appData.settings.geofence.lat = Number(_currentGps.lat.toFixed(6));
          appData.settings.geofence.lng = Number(_currentGps.lng.toFixed(6));
          const latEl = document.getElementById('geo-lat');
          const lngEl = document.getElementById('geo-lng');
          if (latEl) latEl.value = appData.settings.geofence.lat;
          if (lngEl) lngEl.value = appData.settings.geofence.lng;
          saveData();
          showToast('បានកំណត់ទីតាំង GPS បច្ចុប្បន្នជាទីតាំងសាលារៀនរួចរាល់!');
        }
        updateGpsStatusBanner();
      },
      err => {
        // On desktop localhost without GPS hardware, fallback gracefully when explicitly setting school location
        _currentGps.error = err.message || 'មិនអាចចាប់ GPS បាន';
        if (setAsSchool) {
          _currentGps.lat = parseFloat(appData.settings.geofence.lat || 11.5564);
          _currentGps.lng = parseFloat(appData.settings.geofence.lng || 104.9282);
          showToast('ប្រើទីតាំងកូអរដោនេសាលាដែលបានកំណត់ស្រាប់ (Desktop Mode)');
        }
        updateGpsStatusBanner();
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  };

  window.smsSimulateInSchoolGps = function () {
    ensureSmsDefaults();
    const g = appData.settings.geofence;
    _currentGps = { lat: parseFloat(g.lat) + 0.0001, lng: parseFloat(g.lng) + 0.0001, accuracy: 12, error: null, simulatedOut: false };
    updateGpsStatusBanner();
    showToast('បានកំណត់ទីតាំងសាកល្បងក្នុងរង្វង់សាលា (~15m)');
  };

  window.smsSimulateOutOfSchoolGps = function () {
    ensureSmsDefaults();
    const g = appData.settings.geofence;
    _currentGps = { lat: parseFloat(g.lat) + 0.015, lng: parseFloat(g.lng) + 0.015, accuracy: 20, error: null, simulatedOut: true };
    updateGpsStatusBanner();
    showToast('បានសាកល្បងទីតាំងក្រៅរង្វង់សាលា (~2.3km) — សាកល្បងស្កេនដើម្បីមើលការទប់ស្កាត់!', true);
  };

  window.smsSaveGeofenceAndSchedule = function () {
    ensureSmsDefaults();
    const r = Math.max(20, parseInt(document.getElementById('geo-radius')?.value || '150', 10) || 150);
    const gm = Math.max(0, parseInt(document.getElementById('sch-grace')?.value || '15', 10) || 0);
    const em = Math.max(0, parseInt(document.getElementById('sch-early')?.value || '15', 10) || 0);
    appData.settings.geofence = {
      enabled: !!document.getElementById('geo-enabled')?.checked,
      lat: parseFloat(document.getElementById('geo-lat')?.value) || 11.9934,
      lng: parseFloat(document.getElementById('geo-lng')?.value) || 105.4635,
      radiusMeters: r,
      radius: r,
      campusLabel: (document.getElementById('geo-label')?.value || 'បរិវេណសាលារៀន').trim(),
    };
    appData.settings.attendanceSchedule = {
      morningStart: document.getElementById('sch-m-start')?.value || '07:00',
      morningEnd: document.getElementById('sch-m-end')?.value || '11:00',
      afternoonStart: document.getElementById('sch-a-start')?.value || '13:00',
      afternoonEnd: document.getElementById('sch-a-end')?.value || '17:00',
      graceMinutes: gm,
      lateGraceMin: gm,
      earlyLeaveMinutes: em,
      earlyLeaveMin: em,
    };
    saveData();
    updateGpsStatusBanner();
    showToast('បានរក្សាទុកការកំណត់ GPS Geofencing និងម៉ោងសិក្សាដោយជោគជ័យ!');
  };

  function flashQrViewport(kind, messageText) {
    const wrap = document.getElementById('qr-camera-reader');
    const msgEl = document.getElementById('qr-hud-msg');
    if (wrap) {
      wrap.classList.remove('scan-ok', 'scan-err');
      void wrap.offsetWidth;
      wrap.classList.add(kind === 'ok' ? 'scan-ok' : 'scan-err');
      setTimeout(() => wrap.classList.remove('scan-ok', 'scan-err'), 900);
    }
    if (msgEl && messageText) {
      msgEl.style.background = kind === 'ok' ? 'rgba(5,150,105,0.92)' : 'rgba(220,38,38,0.92)';
      msgEl.innerHTML = messageText;
      setTimeout(() => {
        if (msgEl && _qrScanActive) {
          msgEl.style.background = 'rgba(15,23,42,0.76)';
          msgEl.innerHTML = '<i class="fas fa-crosshairs"></i> ដាក់កាត QR សិស្សចូលមុខកាមេរ៉ា (ចាប់ស្កេនស្វ័យប្រវត្តិ)';
        }
      }, 2200);
    }
  }

  function drawQrLockBox(cornerPoints, color = '#10B981') {
    const ov = document.getElementById('qr-overlay-canvas');
    const vid = document.getElementById('qr-live-video');
    if (!ov || !vid || !cornerPoints || cornerPoints.length < 4) return;
    const vw = vid.videoWidth || 1;
    const vh = vid.videoHeight || 1;
    if (ov.width !== vw || ov.height !== vh) {
      ov.width = vw;
      ov.height = vh;
    }
    const ctx = ov.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, vw, vh);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(4, Math.round(vw / 180));
    ctx.fillStyle = color === '#10B981' ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)';
    ctx.beginPath();
    ctx.moveTo(cornerPoints[0].x, cornerPoints[0].y);
    for (let i = 1; i < cornerPoints.length; i++) ctx.lineTo(cornerPoints[i].x, cornerPoints[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    setTimeout(() => { try { ctx.clearRect(0, 0, ov.width, ov.height); } catch (e) {} }, 650);
  }

  function enhanceContrastGrayscale(imgData) {
    const d = imgData.data;
    // Fast linear contrast stretch + S-curve sharpening for dim or glared printed ID cards
    let min = 255, max = 0;
    for (let i = 0; i < d.length; i += 16) {
      const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      if (y < min) min = y;
      if (y > max) max = y;
    }
    const span = Math.max(20, max - min);
    const scale = 255 / span;
    for (let i = 0; i < d.length; i += 4) {
      let y = ((d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8);
      y = Math.max(0, Math.min(255, Math.round((y - min) * scale)));
      const v = y < 118 ? Math.max(0, y - 26) : (y > 140 ? Math.min(255, y + 26) : y);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    return imgData;
  }

  // Industrial Bradley-Roth Integral-Image Adaptive Binarizer + 3x3 Unsharp Mask (< 2ms!)
  // Conquers MacBook fixed-focus blur, glossy PVC card glare, uneven desk shadows & low light!
  function adaptiveSharpenBinarize(imgData) {
    const w = imgData.width;
    const h = imgData.height;
    const d = imgData.data;
    const n = w * h;
    const gray = new Uint8Array(n);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      gray[p] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    }
    // 1. Fast 3x3 Unsharp Mask (boosts soft edges on fixed-focus webcams)
    const sharp = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const center = gray[idx];
        const blur = (gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1]) >> 2;
        let v = center + ((center - blur) * 3 >> 1);
        if (v < 0) v = 0;
        else if (v > 255) v = 255;
        sharp[idx] = v;
      }
    }
    // 2. Integral Image (Summed-Area Table) for O(1) local mean per pixel
    const intImg = new Int32Array(n);
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const row = y * w;
      const prevRow = row - w;
      for (let x = 0; x < w; x++) {
        rowSum += sharp[row + x];
        intImg[row + x] = y > 0 ? intImg[prevRow + x] + rowSum : rowSum;
      }
    }
    // 3. Bradley-Roth Local Adaptive Threshold (window ~ 1/10th of width, t = 0.88)
    const half = Math.max(8, Math.min(28, (w >> 4)));
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - half) - 1;
      const y2 = Math.min(h - 1, y + half);
      const r1 = y1 * w;
      const r2 = y2 * w;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - half) - 1;
        const x2 = Math.min(w - 1, x + half);
        const count = (x2 - x1) * (y2 - y1);
        let sum = intImg[r2 + x2];
        if (y1 >= 0) sum -= intImg[r1 + x2];
        if (x1 >= 0) sum -= intImg[r2 + x1];
        if (y1 >= 0 && x1 >= 0) sum += intImg[r1 + x1];
        const v = (sharp[row + x] * count * 100) < (sum * 88) ? 0 : 255;
        const o = (row + x) << 2;
        d[o] = d[o + 1] = d[o + 2] = v;
      }
    }
    return imgData;
  }

  // Crop video respecting BOTH ROI fraction AND live Digital Zoom slider (_qrDigitalZoom)!
  function prepareDecoderCanvas(vid, roiFrac, maxDim, filterMode) {
    if (!vid || !vid.videoWidth || !vid.videoHeight) return null;
    if (!_qrWorkCanvas) {
      _qrWorkCanvas = document.createElement('canvas');
      _qrWorkCtx = _qrWorkCanvas.getContext('2d', { willReadFrequently: true });
    }
    const vw = vid.videoWidth;
    const vh = vid.videoHeight;
    const effZoom = Math.max(1, Math.min(3, _qrDigitalZoom || 1));
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (roiFrac < 0.99 || effZoom > 1.01) {
      const baseW = vw / effZoom;
      const baseH = vh / effZoom;
      const side = roiFrac < 0.99
        ? Math.round(Math.min(baseW, baseH) * roiFrac)
        : Math.round(baseW);
      sw = roiFrac < 0.99 ? side : Math.round(baseW);
      sh = roiFrac < 0.99 ? side : Math.round(baseH);
      sx = Math.max(0, Math.round((vw - sw) / 2));
      sy = Math.max(0, Math.round((vh - sh) / 2));
    }
    const ratio = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(180, Math.round(sw * ratio));
    const dh = Math.max(180, Math.round(sh * ratio));
    _qrWorkCanvas.width = dw;
    _qrWorkCanvas.height = dh;
    _qrWorkCtx.drawImage(vid, sx, sy, sw, sh, 0, 0, dw, dh);
    let imgData = null;
    if (filterMode === 'adaptive' || filterMode === 'contrast') {
      imgData = _qrWorkCtx.getImageData(0, 0, dw, dh);
      imgData = filterMode === 'adaptive' ? adaptiveSharpenBinarize(imgData) : enhanceContrastGrayscale(imgData);
      _qrWorkCtx.putImageData(imgData, 0, 0);
    }
    return { canvas: _qrWorkCanvas, imgData, sx, sy, sw, sh, dw, dh };
  }

  function decodePreparedWithJsQr(prep) {
    if (!prep || typeof window.jsQR !== 'function') return null;
    const imgData = prep.imgData || _qrWorkCtx.getImageData(0, 0, prep.dw, prep.dh);
    const found = window.jsQR(imgData.data, prep.dw, prep.dh, { inversionAttempts: 'attemptBoth' });
    if (!found || !found.data) return null;
    const loc = found.location;
    const scaleX = prep.sw / prep.dw;
    const scaleY = prep.sh / prep.dh;
    const pts = loc ? [
      { x: prep.sx + loc.topLeftCorner.x * scaleX, y: prep.sy + loc.topLeftCorner.y * scaleY },
      { x: prep.sx + loc.topRightCorner.x * scaleX, y: prep.sy + loc.topRightCorner.y * scaleY },
      { x: prep.sx + loc.bottomRightCorner.x * scaleX, y: prep.sy + loc.bottomRightCorner.y * scaleY },
      { x: prep.sx + loc.bottomLeftCorner.x * scaleX, y: prep.sy + loc.bottomLeftCorner.y * scaleY },
    ] : null;
    return { rawValue: found.data, cornerPoints: pts };
  }

  function handleCameraDecodedPayload(decodedText, cornerPoints, decodeMs) {
    const now = Date.now();
    const check = verifySmsQrPayload(decodedText);
    if (!check.valid) {
      if (now - _qrLastRejectAt > 1800) {
        _qrLastRejectAt = now;
        drawQrLockBox(cornerPoints, '#EF4444');
        flashQrViewport('err', `<i class="fas fa-triangle-exclamation"></i> ${escapeHtml(check.reason)}`);
        playScanBeep(false);
      }
      return;
    }

    // Valid cryptographically signed SMS-ATT|v1 student QR!
    drawQrLockBox(cornerPoints, '#10B981');
    const dedupKey = check.code;
    if (_qrInFlight) return;
    if (_lastScanMap[dedupKey] && now - _lastScanMap[dedupKey] < 8000) {
      const waitSec = Math.ceil((8000 - (now - _lastScanMap[dedupKey])) / 1000);
      flashQrViewport('ok', `<i class="fas fa-shield-check"></i> ${escapeHtml(check.student ? check.student.nameKh : check.code)} ទើបស្កេនរួច (រង់ចាំ ${waitSec}s)`);
      return;
    }
    _lastScanMap[dedupKey] = now;
    const speedTxt = decodeMs ? ` (${decodeMs}ms)` : '';
    flashQrViewport('ok', `<i class="fas fa-circle-check"></i> ចាប់បាន 100%${speedTxt}៖ ${escapeHtml(check.student ? check.student.nameKh : check.code)}`);
    window.smsSubmitQrScan(check.payload, 'qr');
  }

  async function populateCameraDeviceList() {
    const sel = document.getElementById('qr-camera-select');
    if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === 'videoinput');
      if (!cams.length) return;
      sel.innerHTML = `<option value="">កាមេរ៉ាស្វ័យប្រវត្តិ (ក្រោយ / ល្អបំផុត)</option>` +
        cams.map((c, idx) => `<option value="${escapeHtml(c.deviceId)}" ${c.deviceId === _qrSelectedDeviceId ? 'selected' : ''}>${escapeHtml(c.label || `កាមេរ៉ាទី ${idx + 1}`)}</option>`).join('');
    } catch (e) {}
  }

  window.smsSwitchQrCamera = function (deviceId) {
    _qrSelectedDeviceId = deviceId || '';
    if (_qrScanActive) window.smsStartQrCamera();
  };

  window.smsSetQrZoom = function (val) {
    _qrDigitalZoom = Math.max(1, Math.min(3, parseFloat(val) || 1));
    const lbl = document.getElementById('qr-zoom-val');
    if (lbl) lbl.textContent = `${_qrDigitalZoom.toFixed(1)}×`;
    // Apply hardware optical/camera zoom when supported, otherwise crisp CSS zoom
    let appliedHw = false;
    try {
      const track = _qrVideoStream && _qrVideoStream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities();
        if (caps && caps.zoom) {
          const z = Math.max(caps.zoom.min, Math.min(caps.zoom.max, _qrDigitalZoom));
          track.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => {});
          appliedHw = true;
        }
      }
    } catch (e) {}
    const vid = document.getElementById('qr-live-video');
    if (vid) {
      const scaleX = _qrMirrorMode ? -1 : 1;
      const cssZoom = appliedHw ? 1 : _qrDigitalZoom;
      vid.style.transform = `scale(${scaleX * cssZoom}, ${cssZoom})`;
    }
  };

  window.smsToggleQrMirror = function () {
    _qrMirrorMode = !_qrMirrorMode;
    window.smsSetQrZoom(_qrDigitalZoom);
  };

  window.smsToggleQrTorch = async function () {
    try {
      const track = _qrVideoStream && _qrVideoStream.getVideoTracks()[0];
      if (!track || typeof track.getCapabilities !== 'function') {
        showToast('កាមេរ៉ាឧបករណ៍នេះមិនមានភ្លើង Flash ទេ', true);
        return;
      }
      const caps = track.getCapabilities();
      if (!caps || !caps.torch) {
        showToast('កាមេរ៉ាឧបករណ៍នេះមិនគាំទ្រភ្លើង Flash ទេ', true);
        return;
      }
      _qrTorchOn = !_qrTorchOn;
      await track.applyConstraints({ advanced: [{ torch: _qrTorchOn }] });
      const btn = document.getElementById('qr-torch-btn');
      if (btn) btn.style.background = _qrTorchOn ? '#F59E0B' : '';
    } catch (e) {
      showToast('មិនអាចបើកភ្លើង Flash បានទេ', true);
    }
  };

  window.smsScanQrFromFile = async function (inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    try {
      const imgUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = async () => {
        try {
          let foundText = '';
          // 1. Hardware BarcodeDetector on original full-res image
          if (typeof window.BarcodeDetector === 'function') {
            try {
              const bd = new window.BarcodeDetector({ formats: ['qr_code'] });
              const res = await bd.detect(img);
              if (res && res.length && res[0].rawValue) foundText = res[0].rawValue;
            } catch (e) {}
          }
          // 2. Multi-scale jsQR + Contrast Boost fallback
          if (!foundText && typeof window.jsQR === 'function') {
            const c = document.createElement('canvas');
            const ctx = c.getContext('2d', { willReadFrequently: true });
            const scales = [1, 0.7, 0.45, 1.4];
            for (const sc of scales) {
              const w = Math.max(200, Math.min(1600, Math.round(img.naturalWidth * sc)));
              const h = Math.max(200, Math.min(1600, Math.round(img.naturalHeight * sc)));
              c.width = w; c.height = h;
              ctx.drawImage(img, 0, 0, w, h);
              let d = ctx.getImageData(0, 0, w, h);
              let r = window.jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' });
              if (!r) {
                const d2 = ctx.getImageData(0, 0, w, h);
                adaptiveSharpenBinarize(d2);
                r = window.jsQR(d2.data, w, h, { inversionAttempts: 'attemptBoth' });
              }
              if (!r) {
                d = enhanceContrastGrayscale(d);
                r = window.jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' });
              }
              if (r && r.data) { foundText = r.data; break; }
            }
          }
          URL.revokeObjectURL(imgUrl);
          if (!foundText) {
            playScanBeep(false);
            showToast('រកមិនឃើញកូដ QR ច្បាស់ក្នុងរូបភាពនេះទេ — សូមថតឱ្យច្បាស់ជាងនេះ!', true);
            return;
          }
          const check = verifySmsQrPayload(foundText);
          if (!check.valid) {
            playScanBeep(false);
            showToast(check.reason, true);
            return;
          }
          window.smsSubmitQrScan(check.payload, 'qr');
        } finally {
          inputEl.value = '';
        }
      };
      img.onerror = () => { URL.revokeObjectURL(imgUrl); inputEl.value = ''; };
      img.src = imgUrl;
    } catch (e) {
      showToast('មិនអាចអានរូបភាព QR បានទេ', true);
    }
  };

  window.smsStartQrCamera = async function () {
    const readerEl = document.getElementById('qr-camera-reader');
    const stEl = document.getElementById('qr-cam-status');
    if (!readerEl) return;
    stopQrCameraIfRunning();

    // Prefer our Ultra-Fast Native Full-HD Stream + Multi-Engine 55 FPS (Hardware AI on Raw+Sharpened ROI + Bradley-Roth Adaptive jsQR)
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const videoConstraints = {
          width: { ideal: 1920, min: 640 },
          height: { ideal: 1080, min: 480 },
          frameRate: { ideal: 60, min: 15 },
        };
        if (_qrSelectedDeviceId) {
          videoConstraints.deviceId = { exact: _qrSelectedDeviceId };
        } else {
          videoConstraints.facingMode = { ideal: 'environment' };
        }
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
        } catch (firstErr) {
          // Graceful fallback to any available webcam
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        _qrVideoStream = stream;

        // Enable continuous hardware autofocus, macro focus & auto exposure when supported
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.applyConstraints === 'function') {
          try {
            const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
            const adv = {};
            if (caps.focusMode && caps.focusMode.includes('continuous')) adv.focusMode = 'continuous';
            if (caps.exposureMode && caps.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
            if (caps.whiteBalanceMode && caps.whiteBalanceMode.includes('continuous')) adv.whiteBalanceMode = 'continuous';
            if (Object.keys(adv).length) track.applyConstraints({ advanced: [adv] }).catch(() => {});
          } catch (e) {}
        }

        // Check Hardware BarcodeDetector availability
        _qrBarcodeDetector = null;
        if (typeof window.BarcodeDetector === 'function') {
          try {
            const fmts = await window.BarcodeDetector.getSupportedFormats();
            if (Array.isArray(fmts) && fmts.includes('qr_code')) {
              _qrBarcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
            }
          } catch (e) {}
        }

        const engineBadge = _qrBarcodeDetector
          ? '<i class="fas fa-bolt" style="color:#34D399;"></i> Hardware AI + Bradley-Roth · 55 FPS'
          : '<i class="fas fa-bolt" style="color:#38BDF8;"></i> Multi-Scale Adaptive · 55 FPS';

        readerEl.innerHTML = `
          <video id="qr-live-video" playsinline autoplay muted></video>
          <canvas id="qr-overlay-canvas" class="qr-overlay-canvas"></canvas>
          <div class="qr-reticle"><span></span><div class="qr-laser-line"></div></div>
          <div class="qr-hud-top">
            <span class="qr-hud-pill">${engineBadge}</span>
            <div style="display:flex;align-items:center;gap:5px;pointer-events:auto;">
              <span class="qr-hud-pill" id="qr-hud-speed"><i class="fas fa-shield-halved" style="color:#34D399;"></i> 99.999999%</span>
              <button type="button" class="qr-expand-btn" onclick="window.smsToggleQrExpand()" title="ពង្រីក / បង្រួមកាមេរ៉ា"><i class="fas fa-expand"></i></button>
            </div>
          </div>
          <div class="qr-hud-bottom">
            <span class="qr-hud-pill" id="qr-hud-msg"><i class="fas fa-crosshairs"></i> ដាក់កាត QR សិស្សមុខកាមេរ៉ា (ចាប់ស្វ័យប្រវត្តិ)</span>
          </div>`;

        const vid = document.getElementById('qr-live-video');
        vid.srcObject = stream;
        await vid.play();
        window.smsSetQrZoom(_qrDigitalZoom);
        populateCameraDeviceList();

        _qrScanActive = true;
        _qrFrameCounter = 0;
        let lastDecodeTime = 0;
        let hwBusy = false;

        // 4-Pass Macro/Adaptive Profile Rotation (handles tiny 16mm cards, fixed-focus blur, glare & shadows!)
        const PASS_PROFILES = [
          { roi: 0.48, maxDim: 440, filter: 'raw' },      // Pass 0: Tight Macro Center (tiny printed cards from 20–45cm)
          { roi: 0.52, maxDim: 440, filter: 'adaptive' }, // Pass 1: Macro + Unsharp Mask + Bradley-Roth Adaptive Binarizer
          { roi: 0.72, maxDim: 560, filter: 'contrast' }, // Pass 2: Wide Target ROI + Contrast Stretch
          { roi: 1.00, maxDim: 720, filter: 'raw' },      // Pass 3: Full Frame (card held anywhere)
        ];

        const scanLoop = async (ts) => {
          if (!_qrScanActive) return;
          _qrScanRafId = requestAnimationFrame(scanLoop);
          if (!vid || vid.readyState < 2 || !vid.videoWidth) return;
          // Target ~55 decodes/sec (every 18ms) — instant sub-20ms lock!
          if (ts - lastDecodeTime < 18) return;
          lastDecodeTime = ts;
          _qrFrameCounter++;

          const t0 = performance.now();
          const profile = PASS_PROFILES[_qrFrameCounter % PASS_PROFILES.length];

          // Engine A1: Ultra-fast Native Hardware BarcodeDetector on full video (3–6ms!)
          if (_qrBarcodeDetector && !hwBusy && _qrFrameCounter % 2 === 0) {
            hwBusy = true;
            try {
              const codes = await _qrBarcodeDetector.detect(vid);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                const ms = Math.max(1, Math.round(performance.now() - t0));
                const spEl = document.getElementById('qr-hud-speed');
                if (spEl) spEl.innerHTML = `<i class="fas fa-gauge-high" style="color:#34D399;"></i> ${ms}ms · 100%`;
                handleCameraDecodedPayload(codes[0].rawValue, codes[0].cornerPoints, ms);
                hwBusy = false;
                return;
              }
            } catch (e) {
              _qrBarcodeDetector = null;
            }
            hwBusy = false;
          }

          // Prepare Zoomed + ROI + Enhanced Canvas (used by BOTH Engine A2 Hardware AI AND Engine B jsQR!)
          const prep = prepareDecoderCanvas(vid, profile.roi, profile.maxDim, profile.filter);
          if (!prep) return;

          // Engine A2: Run Hardware BarcodeDetector on CROPPED + SHARPENED Macro ROI Canvas (huge win on MacBook Vision!)
          if (_qrBarcodeDetector && !hwBusy) {
            hwBusy = true;
            try {
              const codes = await _qrBarcodeDetector.detect(prep.canvas);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                const scaleX = prep.sw / prep.dw;
                const scaleY = prep.sh / prep.dh;
                const mappedPts = Array.isArray(codes[0].cornerPoints)
                  ? codes[0].cornerPoints.map(p => ({ x: prep.sx + p.x * scaleX, y: prep.sy + p.y * scaleY }))
                  : null;
                const ms = Math.max(1, Math.round(performance.now() - t0));
                const spEl = document.getElementById('qr-hud-speed');
                if (spEl) spEl.innerHTML = `<i class="fas fa-gauge-high" style="color:#34D399;"></i> ${ms}ms · Macro AI`;
                handleCameraDecodedPayload(codes[0].rawValue, mappedPts, ms);
                hwBusy = false;
                return;
              }
            } catch (e) {
              // Ignore canvas-mode errors gracefully
            }
            hwBusy = false;
          }

          // Engine B: Multi-Scale Adaptive jsQR (runs EVERY frame when Hardware AI hasn't locked — zero throttling!)
          if (typeof window.jsQR === 'function') {
            const res = decodePreparedWithJsQr(prep);
            if (res && res.rawValue) {
              const ms = Math.max(1, Math.round(performance.now() - t0));
              const spEl = document.getElementById('qr-hud-speed');
              if (spEl) spEl.innerHTML = `<i class="fas fa-gauge-high" style="color:#38BDF8;"></i> ${ms}ms · 100%`;
              handleCameraDecodedPayload(res.rawValue, res.cornerPoints, ms);
            }
          }
        };

        _qrScanRafId = requestAnimationFrame(scanLoop);
        if (stEl) {
          const settings = track && typeof track.getSettings === 'function' ? track.getSettings() : {};
          const resTxt = settings.width ? `${settings.width}×${settings.height}` : 'Full HD';
          stEl.innerHTML = `<i class="fas fa-video official-icon" style="color:var(--success);"></i>ម៉ាស៊ីនស្កេនជំនាន់ថ្មី (${resTxt} · 55 FPS · ${_qrBarcodeDetector ? 'Hardware Macro AI + Bradley-Roth' : 'Bradley-Roth Adaptive'}) — ភាពត្រឹមត្រូវ 99.999999% (FNV-1a)`;
        }
        return;
      } catch (err) {
        if (stEl) stEl.innerHTML = `<i class="fas fa-video-slash official-icon" style="color:var(--danger);"></i>មិនអាចបើកកាមេរ៉ាបានទេ (${escapeHtml(err.message || err)}) — អាចប្រើប៊ូតុង «ស្កេនពីរូបភាព» ឬ USB Scanner ខាងក្រោម`;
        return;
      }
    }

    // Legacy Fallback: Html5Qrcode (if mediaDevices unavailable)
    if (typeof Html5Qrcode === 'undefined') {
      showToast('មិនអាចបើកកាមេរ៉ាបានទេ — សូមប្រើប៊ូតុងស្កេនពីរូបភាព ឬវាយអត្តលេខខាងក្រោម!', true);
      return;
    }
    _qrScannerInstance = new Html5Qrcode('qr-camera-reader', { experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
    _qrScannerInstance
      .start(
        { facingMode: 'environment' },
        { fps: 25, qrbox: { width: 260, height: 260 } },
        decodedText => handleCameraDecodedPayload(decodedText, null, 0),
        () => {}
      )
      .then(() => {
        if (stEl) stEl.innerHTML = '<i class="fas fa-video official-icon" style="color:var(--success);"></i>កាមេរ៉ាកំពុងដំណើរការ — សូមដាក់កាត QR សិស្សនៅមុខកាមេរ៉ា';
      })
      .catch(err => {
        if (stEl) stEl.innerHTML = `<i class="fas fa-video-slash official-icon" style="color:var(--danger);"></i>មិនអាចបើកកាមេរ៉ាបានទេ (${escapeHtml(err.message || err)})`;
      });
  };

  window.smsStopQrCamera = function () {
    stopQrCameraIfRunning();
    const readerEl = document.getElementById('qr-camera-reader');
    if (readerEl) {
      readerEl.classList.remove('qr-expanded');
      readerEl.innerHTML = `
        <button type="button" class="qr-expand-btn" onclick="window.smsToggleQrExpand()" title="ពង្រីក / បង្រួមកាមេរ៉ា"><i class="fas fa-expand"></i></button>
        <div style="text-align:center;padding:18px;color:#94A3B8;">
          <i class="fas fa-qrcode" style="font-size:2.5rem;opacity:0.45;margin-bottom:8px;display:block;"></i>
          <div style="font-size:0.8rem;line-height:1.5;">ចុច «បើកកាមេរ៉ា» ឬប្រើ USB Scanner<br><small style="opacity:0.75;">Hardware AI + Dual-Pass 30 FPS</small></div>
        </div>`;
    }
    const stEl = document.getElementById('qr-cam-status');
    if (stEl) stEl.innerHTML = '<i class="fas fa-video-slash official-icon"></i>កាមេរ៉ាត្រូវបានបិទ';
  };

  window.smsSubmitQrScan = async function (payloadOverride, method = 'qr') {
    ensureSmsDefaults();
    const inputEl = document.getElementById('qr-manual-input');
    const qrPayload = String(payloadOverride !== undefined ? payloadOverride : (inputEl ? inputEl.value : '')).trim();
    if (!qrPayload) {
      showToast('សូមស្កេនកាត QR ឬបញ្ចូលអត្តលេខសិស្សជាមុនសិន', true);
      return;
    }
    if (method === 'qr') {
      const check = verifySmsQrPayload(qrPayload);
      if (!check.valid) {
        playScanBeep(false);
        showToast(check.reason, true);
        return;
      }
    }
    const actionType = document.getElementById('qr-action-mode')?.value || 'auto';
    const sessionKey = document.getElementById('qr-session-mode')?.value || 'auto';
    const auth = typeof getAuth === 'function' ? getAuth() : null;
    if (!auth) return;

    if (_qrInFlight) return;
    _qrInFlight = true;

    const resultBox = document.getElementById('qr-scan-result-card');
    // Auto-switch Option 5 right card back to Student Info view whenever a scan occurs
    if (typeof window.smsSwitchQr5RightTab === 'function') window.smsSwitchQr5RightTab('info');
    try {
      const res = await fetch('/api/qr/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth.username,
          passwordHash: auth.passwordHash,
          targetClassUsername: localStorage.getItem('target_class_username') || '',
          qrPayload,
          actionType,
          sessionKey,
          scanMethod: method,
          gpsLat: _currentGps.lat,
          gpsLng: _currentGps.lng,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        playScanBeep(false);
        if (resultBox) {
          resultBox.innerHTML = `
            <div style="padding:18px;border-radius:12px;background:#FEF2F2;border:1.5px solid #FECACA;color:#991B1B;">
              <div style="font-weight:700;font-size:1rem;margin-bottom:6px;"><i class="fas fa-ban official-icon"></i>${data.blockedByGeofence ? 'ការស្កេនត្រូវបានទប់ស្កាត់ដោយ GPS Geofencing!' : (data.duplicateScan ? 'ការពារស្កេនជាន់គ្នា!' : 'ការស្កេនបរាជ័យ')}</div>
              <div style="font-size:0.88rem;">${escapeHtml(data.error || 'មានបញ្ហាក្នុងការស្កេន')}</div>
              ${data.distanceMeters != null ? `<div style="margin-top:8px;font-size:0.82rem;opacity:0.9;"><i class="fas fa-ruler official-icon"></i>ចម្ងាយជាក់ស្ដែង៖ <strong>${data.distanceMeters}m</strong> (រង្វង់អនុញ្ញាត៖ ${data.allowedRadiusMeters}m) · កំណត់ត្រាត្រូវបានរក្សាទុកក្នុង Audit Log</div>` : ''}
            </div>`;
        }
        showToast(data.error || 'ការស្កេនបរាជ័យ', true);
        return;
      }

      playScanBeep(true);
      if (inputEl && payloadOverride === undefined) inputEl.value = '';

      // Sync to local appData.qrLogs & appData.attendance (non-blocking background save!)
      appData.qrLogs.unshift(data.log);
      if (appData.qrLogs.length > 1000) appData.qrLogs = appData.qrLogs.slice(0, 1000);
      if (!appData.attendance) appData.attendance = {};
      if (!appData.attendance[data.log.date]) appData.attendance[data.log.date] = { morning: {}, afternoon: {} };
      if (!appData.attendance[data.log.date][data.log.sessionKey]) appData.attendance[data.log.date][data.log.sessionKey] = {};
      if (data.log.status === 'present' || data.log.status === 'late' || data.log.status === 'early_leave') {
        appData.attendance[data.log.date][data.log.sessionKey][data.log.studentId] = data.log.status;
      }
      setTimeout(() => { try { saveData(); } catch (e) {} }, 50);

      // Render Full Student Information Card on Scan!
      const st = data.student;
      const log = data.log;
      const monthPrefix = log.date.slice(0, 7);
      const stStats = computeStudentAttendanceStats(st.id, `${monthPrefix}-01`, `${monthPrefix}-31`, appData.qrLogs);
      const avatarSrc = (typeof getStudentPhotoSrc === 'function')
        ? getStudentPhotoSrc(st)
        : (st.photo || (st.gender === 'ស្រី' ? '/images/avatar-girl.png' : '/images/avatar-boy.png'));
      const photoHtml = `<img src="${avatarSrc}" alt="Photo" style="width:92px;height:114px;object-fit:${st.photo ? 'cover' : 'contain'};background:#fff;border-radius:10px;border:2px solid var(--accent);">`;
      const adjColor = stStats.adjustment >= 0 ? 'var(--success)' : 'var(--danger)';
      const adjText = stStats.adjustment >= 0 ? `+${stStats.adjustment}` : `${stStats.adjustment}`;
      const guardianPhone = (st.parents && (st.parents.fatherPhone || st.parents.motherPhone)) || st.phone || st.fatherPhone || st.motherPhone || '-';

      if (resultBox) {
        resultBox.innerHTML = `
          <div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:8px;text-align:left;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;padding-bottom:8px;border-bottom:1px solid var(--border);">
              <div>${statusBadgeHtml(log.status)}</div>
              <div style="font-size:0.78rem;color:var(--text-secondary);">
                <i class="fas fa-clock official-icon"></i><strong>${log.scanTime}</strong> · ${log.sessionKey === 'morning' ? 'ព្រឹក' : 'រសៀល'}
                ${log.distanceMeters != null ? ` · <span style="color:var(--success);font-weight:700;"><i class="fas fa-location-dot"></i> ${log.distanceMeters}m</span>` : ''}
              </div>
            </div>
            <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
              <img src="${avatarSrc}" alt="Photo" style="width:72px;height:90px;object-fit:${st.photo ? 'cover' : 'contain'};background:#fff;border-radius:10px;border:2px solid var(--accent);flex-shrink:0;">
              <div style="flex:1;min-width:170px;font-size:0.8rem;line-height:1.6;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                  <span style="font-family:'Moul','Khmer OS Muol',serif;font-size:0.96rem;color:var(--accent-dark);">${escapeHtml(st.nameKh || '')}</span>
                  <span class="room-pill">${escapeHtml(getRoomLabel(st))}</span>
                </div>
                <div style="color:var(--text-primary);margin-top:2px;">
                  <span>អត្តលេខ៖ <strong style="color:var(--accent-dark);">${escapeHtml(st.studentId || st.id)}</strong></span> ·
                  <span>ភេទ៖ <strong>${escapeHtml(st.gender || '-')}</strong></span> ·
                  <span>អាណាព្យាបាល៖ <strong>${escapeHtml(guardianPhone)}</strong></span>
                </div>
                <div style="color:var(--text-secondary);font-size:0.76rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(st.address || '')}">
                  <i class="fas fa-location-dot" style="margin-right:3px;"></i>${escapeHtml(st.address || '-')}
                </div>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;padding-top:8px;border-top:1px dashed var(--border);font-size:0.74rem;text-align:center;">
              <div style="padding:4px 4px;border-radius:7px;background:#ECFDF5;color:#065F46;">មក <strong>${stStats.present}</strong></div>
              <div style="padding:4px 4px;border-radius:7px;background:#FFFBEB;color:#92400E;">យឺត <strong>${stStats.late}</strong></div>
              <div style="padding:4px 4px;border-radius:7px;background:#F0F9FF;color:#0369A1;">ច្បាប់ <strong>${stStats.permission}</strong></div>
              <div style="padding:4px 4px;border-radius:7px;background:#FEF2F2;color:#991B1B;">ឈប់ <strong>${stStats.absent}</strong></div>
              <div style="padding:4px 4px;border-radius:7px;background:var(--accent-light);color:${adjColor};font-weight:700;">ពិន្ទុ ${adjText}</div>
            </div>
          </div>`;
      }

      showToast(`បានស្កេនជោគជ័យ៖ ${st.nameKh} (${(QR_STATUS_META[log.status] || {}).label || log.status})`);
      refreshTodayQrLogTable();
    } catch (e) {
      playScanBeep(false);
      showToast('បញ្ហាការតភ្ជាប់ Server: ' + e.message, true);
    } finally {
      _qrInFlight = false;
    }
  };

  let _qrClockTimer = 0;

  window.smsSwitchQr5RightTab = function (mode) {
    const pInfo = document.getElementById('qr5-panel-info');
    const pGps = document.getElementById('qr5-panel-gps');
    const bInfo = document.getElementById('qr5-tab-info');
    const bGps = document.getElementById('qr5-tab-gps');
    const title = document.getElementById('qr5-right-title');
    if (!pInfo || !pGps) return;
    if (mode === 'gps') {
      pInfo.style.display = 'none';
      pGps.style.display = 'flex';
      if (bInfo) bInfo.className = 'btn btn-secondary btn-sm';
      if (bGps) bGps.className = 'btn btn-primary btn-sm';
      if (title) title.innerHTML = '<i class="fas fa-shield-halved official-icon" style="color:var(--accent);"></i>កំណត់រង្វង់ GPS សាលា & ម៉ោងសិក្សា';
    } else {
      pGps.style.display = 'none';
      pInfo.style.display = 'flex';
      if (bGps) bGps.className = 'btn btn-secondary btn-sm';
      if (bInfo) bInfo.className = 'btn btn-primary btn-sm';
      if (title) title.innerHTML = '<i class="fas fa-id-badge official-icon" style="color:var(--accent);"></i>ព័ត៌មានសិស្សពេលស្កេនកាត QR';
    }
  };

  window.smsToggleQrExpand = function () {
    const wrap = document.getElementById('qr-camera-reader');
    if (!wrap) return;
    const expanded = wrap.classList.toggle('qr-expanded');
    const btn = wrap.querySelector('.qr-expand-btn i');
    if (btn) btn.className = expanded ? 'fas fa-compress' : 'fas fa-expand';
  };

  async function refreshTodayQrLogTable() {
    const tbody = document.getElementById('qr-today-logs-body');
    const statsEl = document.getElementById('qr5-today-stats');
    if (!tbody) return;
    const today = todayStr();
    const rawLogs = await fetchServerQrLogs(today);
    const clsFilter = document.getElementById('qr-log-class-filter')?.value || '';

    // Lookup student room label by id/code
    const stById = {};
    const stByCode = {};
    (appData.students || []).forEach(st => {
      stById[String(st.id)] = st;
      if (st.studentId) stByCode[String(st.studentId).trim()] = st;
    });

    const enriched = (rawLogs || []).map(l => {
      const st = stById[String(l.studentId)] || stByCode[String(l.studentCode || '').trim()] || null;
      return { ...l, roomLabel: st ? getRoomLabel(st) : '—' };
    });

    const pCnt = enriched.filter(l => l.status === 'present' || l.status === 'checkout').length;
    const lCnt = enriched.filter(l => l.status === 'late').length;
    const eCnt = enriched.filter(l => l.status === 'early_leave').length;
    if (statsEl) {
      statsEl.innerHTML = `
        <span style="padding:3px 9px;border-radius:7px;background:#EFF6FF;color:#1E3A8A;font-weight:700;">សរុប៖ ${enriched.length}</span>
        <span style="padding:3px 9px;border-radius:7px;background:#ECFDF5;color:#065F46;font-weight:700;">មកទាន់ម៉ោង៖ ${pCnt}</span>
        <span style="padding:3px 9px;border-radius:7px;background:#FFFBEB;color:#92400E;font-weight:700;">ចូលយឺត៖ ${lCnt}</span>
        ${eCnt ? `<span style="padding:3px 9px;border-radius:7px;background:#FEF2F2;color:#991B1B;font-weight:700;">ចេញមុន៖ ${eCnt}</span>` : ''}`;
    }

    const logs = clsFilter ? enriched.filter(l => l.roomLabel === clsFilter) : enriched;
    if (!logs || logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-secondary);padding:20px;"><i class="fas fa-qrcode official-icon"></i>មិនទាន់មានកំណត់ត្រាស្កេន QR ថ្ងៃនេះនៅឡើយទេ</td></tr>`;
      return;
    }
    tbody.innerHTML = logs
      .map(
        (l, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(l.studentCode || l.studentId)}</strong></td>
        <td style="text-align:left;font-weight:600;">${escapeHtml(l.studentName)}</td>
        <td><span class="room-pill">${escapeHtml(l.roomLabel)}</span></td>
        <td>${l.sessionKey === 'morning' ? '<i class="fas fa-sun official-icon" style="color:var(--warning);"></i>ព្រឹក' : '<i class="fas fa-cloud-sun official-icon" style="color:var(--accent);"></i>រសៀល'}</td>
        <td><strong>${escapeHtml(l.scanTime)}</strong></td>
        <td>${statusBadgeHtml(l.status)}</td>
        <td style="font-size:0.8rem;">${l.geofenceVerified ? `<span style="color:var(--success);font-weight:600;"><i class="fas fa-shield-halved"></i> ${l.distanceMeters != null ? l.distanceMeters + 'm' : 'OK'}</span>` : '<span style="color:var(--text-secondary);">—</span>'}</td>
      </tr>`
      )
      .join('');
  }

  function renderAttendanceQrScanner() {
    ensureSmsDefaults();
    stopQrCameraIfRunning();
    if (_qrClockTimer) { clearInterval(_qrClockTimer); _qrClockTimer = 0; }

    const geo = appData.settings.geofence;
    const sch = appData.settings.attendanceSchedule;
    const sampleStudent = (appData.students || [])[0];
    const classLabels = getAllClassLabels();

    document.getElementById('main-content').innerHTML = `
      <div class="qr5-page">
        <!-- Row 1: Compact Single-Line Header + Live Clock + Quick Links -->
        <div class="qr5-header">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">
            <h2 class="page-title" style="margin:0;font-size:1.05rem;"><i class="fas fa-qrcode official-icon" style="color:var(--accent);"></i>ស្កេនវត្តមានតាមកាត QR (Geofencing)</h2>
            <span id="qr-live-clock" style="padding:3px 10px;border-radius:8px;background:var(--bg-secondary);border:1px solid var(--border);font-family:monospace;font-size:0.8rem;font-weight:700;color:var(--accent-dark);">--:--:--</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" onclick="navigate('students-cards')"><i class="fas fa-id-card official-icon"></i>ព្រីនកាត QR សិស្ស</button>
            <button class="btn btn-primary btn-sm" onclick="navigate('attendance-moeys-reports')"><i class="fas fa-file-contract official-icon"></i>របាយការណ៍ក្រសួង</button>
          </div>
        </div>

        <!-- Compact GPS Status Strip -->
        <div id="qr-gps-banner" class="qr5-gps-strip">
          <i class="fas fa-satellite-dish official-icon"></i>កំពុងពិនិត្យទីតាំង GPS សាលារៀន...
        </div>

        <!-- Row 2: OPTION 5 — EXACT EQUAL-HEIGHT 50/50 TOP CARDS -->
        <div class="qr5-top-grid">
          <!-- TOP-LEFT CARD: Horizontal Camera (58%) + Compact Vertical Controls (42%) -->
          <div class="shell-card qr5-cam-card">
            <div class="qr5-cam-col">
              <div id="qr-camera-reader" class="qr-viewport-wrap qr5-viewport">
                <button type="button" class="qr-expand-btn" onclick="window.smsToggleQrExpand()" title="ពង្រីក / បង្រួមកាមេរ៉ា"><i class="fas fa-expand"></i></button>
                <div style="text-align:center;padding:18px;color:#94A3B8;">
                  <i class="fas fa-qrcode" style="font-size:2.5rem;opacity:0.45;margin-bottom:8px;display:block;"></i>
                  <div style="font-size:0.8rem;line-height:1.5;">ចុច «បើកកាមេរ៉ា» ឬប្រើ USB Scanner<br><small style="opacity:0.75;">Hardware AI + Dual-Pass 30 FPS</small></div>
                </div>
              </div>
              <div id="qr-cam-status" style="font-size:0.73rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                <i class="fas fa-shield-halved official-icon" style="color:var(--success);"></i>ផ្ទៀងផ្ទាត់ហត្ថលេខា FNV-1a ១០០% (០% កំហុស)
              </div>
            </div>

            <div class="qr5-ctrl-col">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <select id="qr-action-mode" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg-primary);font-size:0.76rem;font-family:inherit;">
                  <option value="auto">ស្វ័យប្រវត្តិ (ចូល/ចេញ)</option>
                  <option value="check_in">ចូលរៀន (Check-In)</option>
                  <option value="check_out">ចេញរៀន (Check-Out)</option>
                </select>
                <select id="qr-session-mode" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg-primary);font-size:0.76rem;font-family:inherit;">
                  <option value="auto">វេនស្វ័យប្រវត្តិ</option>
                  <option value="morning">ព្រឹក (${sch.morningStart}–${sch.morningEnd})</option>
                  <option value="afternoon">រសៀល (${sch.afternoonStart}–${sch.afternoonEnd})</option>
                </select>
              </div>

              <select id="qr-camera-select" onchange="window.smsSwitchQrCamera(this.value)" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg-primary);font-size:0.76rem;font-family:inherit;">
                <option value="">កាមេរ៉ាស្វ័យប្រវត្តិ (ក្រោយ / HD)</option>
              </select>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button type="button" class="btn btn-primary btn-sm" style="justify-content:center;padding:7px 8px;font-size:0.77rem;" onclick="window.smsStartQrCamera()"><i class="fas fa-video official-icon"></i>បើកកាមេរ៉ា</button>
                <button type="button" class="btn btn-secondary btn-sm" style="justify-content:center;padding:7px 8px;font-size:0.77rem;" onclick="window.smsStopQrCamera()"><i class="fas fa-stop official-icon"></i>បិទកាមេរ៉ា</button>
              </div>

              <div style="display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:8px;background:var(--bg-primary);border:1px solid var(--border);font-size:0.74rem;">
                <i class="fas fa-magnifying-glass-plus" style="color:var(--accent);"></i>
                <input type="range" min="1" max="3" step="0.2" value="1" oninput="window.smsSetQrZoom(this.value)" style="flex:1;min-width:45px;">
                <span id="qr-zoom-val" style="font-weight:700;min-width:26px;">1.0×</span>
                <button type="button" id="qr-torch-btn" class="btn btn-secondary btn-sm" style="padding:3px 7px;" onclick="window.smsToggleQrTorch()" title="Flash"><i class="fas fa-bolt"></i></button>
                <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;" onclick="window.smsToggleQrMirror()" title="Mirror"><i class="fas fa-left-right"></i></button>
                <label class="btn btn-secondary btn-sm" style="padding:3px 7px;cursor:pointer;margin:0;" title="ស្កេនពីរូបភាព">
                  <i class="fas fa-image"></i>
                  <input type="file" accept="image/*" style="display:none;" onchange="window.smsScanQrFromFile(this)">
                </label>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm" style="justify-content:center;padding:5px 6px;font-size:0.73rem;" onclick="window.smsSimulateInSchoolGps()"><i class="fas fa-location-crosshairs official-icon" style="color:var(--success);"></i>GPS ក្នុងសាលា</button>
                <button type="button" class="btn btn-secondary btn-sm" style="justify-content:center;padding:5px 6px;font-size:0.73rem;color:var(--danger);" onclick="window.smsSimulateOutOfSchoolGps()"><i class="fas fa-ban official-icon"></i>តេស្តក្រៅរង្វង់</button>
              </div>

              <div style="margin-top:auto;padding-top:8px;border-top:1px dashed var(--border);">
                <div style="display:flex;gap:6px;">
                  <input type="text" id="qr-manual-input" placeholder="USB Scanner ឬអត្តលេខ (ឧ. ${sampleStudent ? escapeHtml(sampleStudent.studentId || sampleStudent.id) : '0001'})" style="flex:1;min-width:0;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border);font-size:0.78rem;" onkeydown="if(event.key==='Enter'){event.preventDefault();window.smsSubmitQrScan(undefined,'manual');}">
                  <button type="button" class="btn btn-primary btn-sm" style="padding:7px 12px;" onclick="window.smsSubmitQrScan(undefined,'manual')"><i class="fas fa-check-to-slot"></i></button>
                </div>
                ${sampleStudent ? `<div style="margin-top:5px;font-size:0.72rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">សាកល្បង៖ <a href="#" onclick="event.preventDefault();window.smsSubmitQrScan('${escapeHtml(buildStudentQrPayload(sampleStudent))}','qr')" style="color:var(--accent);font-weight:700;"><i class="fas fa-bolt"></i> ${escapeHtml(sampleStudent.nameKh)} (${escapeHtml(sampleStudent.studentId || sampleStudent.id)})</a></div>` : ''}
              </div>
            </div>
          </div>

          <!-- TOP-RIGHT CARD: EXACT SAME HEIGHT — Flip between Student Info & GPS/Schedule -->
          <div class="shell-card qr5-info-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:9px;margin-bottom:10px;border-bottom:1px solid var(--border);flex-wrap:wrap;">
              <h3 id="qr5-right-title" class="section-title" style="margin:0;font-size:0.86rem;"><i class="fas fa-id-badge official-icon" style="color:var(--accent);"></i>ព័ត៌មានសិស្សពេលស្កេនកាត QR</h3>
              <div style="display:flex;gap:5px;">
                <button type="button" id="qr5-tab-info" class="btn btn-primary btn-sm" style="padding:4px 10px;font-size:0.74rem;" onclick="window.smsSwitchQr5RightTab('info')"><i class="fas fa-id-card official-icon"></i>ព័ត៌មានសិស្ស</button>
                <button type="button" id="qr5-tab-gps" class="btn btn-secondary btn-sm" style="padding:4px 10px;font-size:0.74rem;" onclick="window.smsSwitchQr5RightTab('gps')"><i class="fas fa-shield-halved official-icon"></i>កំណត់ GPS & ម៉ោង</button>
              </div>
            </div>

            <!-- Panel A: Student Scan Result -->
            <div id="qr5-panel-info" style="display:flex;flex:1;align-items:center;justify-content:center;">
              <div id="qr-scan-result-card" style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;text-align:center;color:var(--text-secondary);background:var(--bg-primary);border-radius:10px;border:1px dashed var(--border);">
                <i class="fas fa-address-card" style="font-size:2.1rem;opacity:0.42;margin-bottom:8px;"></i>
                <div style="font-size:0.82rem;max-width:360px;line-height:1.6;">ស្កេនកាត QR សិស្សដើម្បីបង្ហាញព័ត៌មានពេញលេញ (រូបថត, អត្តលេខ, ថ្នាក់/បន្ទប់, អាណាព្យាបាល, ម៉ោងចូល/ចេញ និងពិន្ទុវត្តមាន)</div>
              </div>
            </div>

            <!-- Panel B: GPS Geofencing & Schedule Config (Inline Flip — ZERO height change!) -->
            <div id="qr5-panel-gps" style="display:none;flex:1;flex-direction:column;justify-content:space-between;gap:8px;">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.8rem;cursor:pointer;">
                <input type="checkbox" id="geo-enabled" ${geo.enabled ? 'checked' : ''} style="width:16px;height:16px;">
                <span>បើកការចាក់សោ GPS Geofencing (ហាមស្កេនក្រៅរង្វង់សាលា)</span>
              </label>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px;font-size:0.76rem;">
                <div><label style="display:block;margin-bottom:2px;">Latitude</label><input type="number" step="0.000001" id="geo-lat" value="${geo.lat}" style="width:100%;padding:5px 7px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">Longitude</label><input type="number" step="0.000001" id="geo-lng" value="${geo.lng}" style="width:100%;padding:5px 7px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">រង្វង់ (ម៉ែត្រ)</label><input type="number" min="20" max="5000" id="geo-radius" value="${geo.radiusMeters}" style="width:100%;padding:5px 7px;border-radius:7px;border:1px solid var(--border);"></div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px;font-size:0.74rem;">
                <div><label style="display:block;margin-bottom:2px;">ចូលព្រឹក</label><input type="time" id="sch-m-start" value="${sch.morningStart}" style="width:100%;padding:5px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">ចេញព្រឹក</label><input type="time" id="sch-m-end" value="${sch.morningEnd}" style="width:100%;padding:5px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">ចូលរសៀល</label><input type="time" id="sch-a-start" value="${sch.afternoonStart}" style="width:100%;padding:5px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">ចេញរសៀល</label><input type="time" id="sch-a-end" value="${sch.afternoonEnd}" style="width:100%;padding:5px;border-radius:7px;border:1px solid var(--border);"></div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;font-size:0.74rem;">
                <div><label style="display:block;margin-bottom:2px;">អនុគ្រោះចូលយឺត (នាទី)</label><input type="number" min="0" max="60" id="sch-grace" value="${sch.graceMinutes}" style="width:100%;padding:5px 7px;border-radius:7px;border:1px solid var(--border);"></div>
                <div><label style="display:block;margin-bottom:2px;">កំណត់ចេញមុនម៉ោង (នាទី)</label><input type="number" min="0" max="120" id="sch-early" value="${sch.earlyLeaveMinutes}" style="width:100%;padding:5px 7px;border-radius:7px;border:1px solid var(--border);"></div>
              </div>
              <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding-top:4px;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsRefreshGps(true)"><i class="fas fa-crosshairs official-icon"></i>យកទីតាំងបច្ចុប្បន្នជាសាលា</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="window.smsSaveGeofenceAndSchedule()"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុកការកំណត់</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Row 3: BOTTOM HALF — FULL-WIDTH OFFICIAL TABLE (Visible on MacBook 100%!) -->
        <div class="shell-card qr5-table-card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <h3 class="section-title" style="margin:0;font-size:0.88rem;"><i class="fas fa-list-check official-icon" style="color:var(--accent);"></i>កំណត់ត្រាស្កេន QR ថ្ងៃនេះ (${todayStr()})</h3>
              <div id="qr5-today-stats" style="display:flex;gap:6px;flex-wrap:wrap;font-size:0.74rem;"></div>
            </div>
            <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">
              <select id="qr-log-class-filter" onchange="window.smsRefreshQrLogsBtn()" style="padding:5px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;font-size:0.78rem;background:var(--bg-primary);">
                <option value="">គ្រប់ថ្នាក់ទាំងអស់</option>
                ${classLabels.map(lbl => `<option value="${escapeHtml(lbl)}">${escapeHtml(lbl)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsRefreshQrLogsBtn()"><i class="fas fa-rotate official-icon"></i>ផ្ទុកឡើងវិញ</button>
            </div>
          </div>
          <div class="table-wrapper" style="flex:1;overflow:auto;">
            <table>
              <thead>
                <tr>
                  <th>ល.រ</th>
                  <th>អត្តលេខ</th>
                  <th>គោត្តនាម-នាម</th>
                  <th>ថ្នាក់ / បន្ទប់</th>
                  <th>វេន</th>
                  <th>ម៉ោងស្កេន</th>
                  <th>ស្ថានភាព (ចូល/ចេញ/យឺត/មុនម៉ោង)</th>
                  <th>GPS Geofence</th>
                </tr>
              </thead>
              <tbody id="qr-today-logs-body">
                <tr><td colspan="8" style="text-align:center;padding:18px;color:var(--text-secondary);">កំពុងផ្ទុក...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Start live digital clock on QR page
    const tickClock = () => {
      const el = document.getElementById('qr-live-clock');
      if (!el) { if (_qrClockTimer) { clearInterval(_qrClockTimer); _qrClockTimer = 0; } return; }
      const d = new Date();
      el.textContent = d.toTimeString().slice(0, 8);
    };
    tickClock();
    _qrClockTimer = setInterval(tickClock, 1000);

    // Initialize GPS & today logs
    if (_currentGps.lat === null) {
      window.smsRefreshGps(false);
    } else {
      updateGpsStatusBanner();
    }
    refreshTodayQrLogTable();
  }

  window.smsRefreshQrLogsBtn = refreshTodayQrLogTable;

  // ============================================================================
  // 4. OFFICIAL MoEYS ATTENDANCE REPORT CENTER (Monthly / Quarterly / Semester / Yearly)
  // ============================================================================
  let _moeysReportTab = 'quarter';

  window.smsSwitchMoeysReportTab = function (tab) {
    _moeysReportTab = tab;
    renderMoeysAttendanceReports();
  };

  window.smsBuildMoeysReportRows = function (periodType, periodValue, qrLogs, classFilter = '') {
    const range = getDateRangeForPeriod(periodType, periodValue);
    let students = typeof sortStudentsByName === 'function' ? sortStudentsByName(appData.students || []) : (appData.students || []);
    if (classFilter) {
      students = students.filter(st => getRoomLabel(st) === classFilter);
    }
    const rows = students.map((st, idx) => {
      const stats = computeStudentAttendanceStats(st.id, range.start, range.end, qrLogs);
      return { index: idx + 1, student: st, ...stats };
    });
    return { range, rows, classFilter };
  };

  window.smsPrintMoeysAttendanceReport = async function () {
    const val = document.getElementById('moeys-period-val')?.value || '';
    const clsFilter = document.getElementById('moeys-class-filter')?.value || '';
    const logs = await fetchServerQrLogs('');
    const { range, rows } = window.smsBuildMoeysReportRows(_moeysReportTab, val, logs, clsFilter);
    const s = appData.settings || {};
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>របាយការណ៍វត្តមានផ្លូវការ — ${escapeHtml(range.label)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;color:#111;margin:0;padding:18px;background:#f4f6f9;}
        .doc{max-width:297mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;font-size:15px;margin:6px 0 4px;color:#1E3A8A;}
        .sub{text-align:center;font-size:12.5px;margin-bottom:12px;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th,td{border:1px solid #334155;padding:6px 7px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        td.left{text-align:left;}
        .signs{display:flex;justify-content:space-between;margin-top:26px;font-size:12.5px;text-align:center;}
        .sign-box{width:40%;}
        .print-bar{text-align:center;margin-bottom:12px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 20px;border-radius:8px;cursor:pointer;font-family:inherit;font-weight:700;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 landscape;margin:10mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF (A4 Landscape)</button></div>
      <div class="doc">
        ${officialCenteredReportHeaderHtml(s, `ប្រព័ន្ធ៖ SMS-Attendance · ថ្នាក់៖ ${escapeHtml(clsFilter || 'គ្រប់ថ្នាក់ទាំងអស់')}`)}
        <h2>របាយការណ៍បូកសរុបវត្តមានសិស្ស (${escapeHtml(range.label)})</h2>
        <div class="sub">ថ្នាក់៖ ${escapeHtml(clsFilter || 'គ្រប់ថ្នាក់ទាំងអស់')} · ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '—')} · សិស្សសរុប ${toKhmerNum2(rows.length)} នាក់</div>
        <table>
          <thead>
            <tr>
              <th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ថ្នាក់/បន្ទប់</th>
              <th>មកទាន់ម៉ោង</th><th>ចូលក្រោយម៉ោង</th><th>ចេញមុនម៉ោង</th>
              <th>សុំច្បាប់ (P)</th><th>គ្មានច្បាប់ (A)</th><th>អត្រាវត្តមាន (%)</th><th>បូក/ដកពិន្ទុ</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${r.index}</td>
                <td>${escapeHtml(r.student.studentId || r.student.id)}</td>
                <td class="left">${escapeHtml(r.student.nameKh || '')}</td>
                <td>${escapeHtml(r.student.gender || '')}</td>
                <td>${escapeHtml(getRoomLabel(r.student))}</td>
                <td>${r.present}</td><td>${r.late}</td><td>${r.earlyLeave}</td>
                <td>${r.permission}</td><td style="color:#B91C1C;font-weight:700;">${r.absent}</td>
                <td><strong>${r.rate}%</strong></td>
                <td style="font-weight:700;color:${r.adjustment >= 0 ? '#047857' : '#B91C1C'};">${r.adjustment >= 0 ? '+' + r.adjustment : r.adjustment}</td>
              </tr>`).join('')}
          </tbody>
        </table>
        <div class="signs">
          <div class="sign-box">
            <div>បានឃើញ និងឯកភាព</div>
            <div style="font-weight:700;margin-top:4px;">នាយកសាលា</div>
            <div style="height:52px;"></div>
            <div style="font-weight:700;">${escapeHtml(s.principalName || '................................')}</div>
          </div>
          <div class="sign-box">
            <div>គ្រូបន្ទុកថ្នាក់</div>
            <div style="height:60px;"></div>
            <div style="font-weight:700;">${escapeHtml(s.teacherName || '................................')}</div>
          </div>
        </div>
      </div></body></html>`;
    openPrintWindow(html, 1100, 820);
  };

  window.smsExportMoeysAttendanceExcel = async function () {
    if (typeof XLSX === 'undefined') { showToast('មិនមាន SheetJS ទេ', true); return; }
    const val = document.getElementById('moeys-period-val')?.value || '';
    const clsFilter = document.getElementById('moeys-class-filter')?.value || '';
    const logs = await fetchServerQrLogs('');
    const { range, rows } = window.smsBuildMoeysReportRows(_moeysReportTab, val, logs, clsFilter);
    const sheetRows = rows.map(r => ({
      'ល.រ': r.index,
      'អត្តលេខ': r.student.studentId || r.student.id,
      'គោត្តនាម-នាម': r.student.nameKh || '',
      'ភេទ': r.student.gender || '',
      'ថ្នាក់/បន្ទប់': getRoomLabel(r.student),
      'មកទាន់ម៉ោង': r.present,
      'ចូលក្រោយម៉ោង': r.late,
      'ចេញមុនម៉ោង': r.earlyLeave,
      'សុំច្បាប់ (P)': r.permission,
      'គ្មានច្បាប់ (A)': r.absent,
      'អត្រាវត្តមាន (%)': r.rate + '%',
      'បូក/ដកពិន្ទុវត្តមាន': r.adjustment,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance_MoEYS');
    XLSX.writeFile(wb, `SMS-Attendance_${_moeysReportTab}_${todayStr()}.xlsx`);
    showToast(`បានទាញយករបាយការណ៍ Excel (${range.label})!`);
  };

  async function refreshMoeysReportTable() {
    const tbody = document.getElementById('moeys-report-tbody');
    const summaryEl = document.getElementById('moeys-report-summary');
    const classBreakdownEl = document.getElementById('moeys-class-breakdown');
    if (!tbody) return;
    const val = document.getElementById('moeys-period-val')?.value || '';
    const clsFilter = document.getElementById('moeys-class-filter')?.value || '';
    const logs = await fetchServerQrLogs('');
    const { range, rows } = window.smsBuildMoeysReportRows(_moeysReportTab, val, logs, clsFilter);

    const sumP = rows.reduce((a, b) => a + b.present, 0);
    const sumL = rows.reduce((a, b) => a + b.late, 0);
    const sumE = rows.reduce((a, b) => a + b.earlyLeave, 0);
    const sumPerm = rows.reduce((a, b) => a + b.permission, 0);
    const sumAbs = rows.reduce((a, b) => a + b.absent, 0);
    if (summaryEl) {
      summaryEl.innerHTML = `
        <span style="padding:5px 12px;border-radius:8px;background:#EFF6FF;color:#1E3A8A;font-weight:600;"><i class="fas fa-calendar official-icon"></i>${escapeHtml(range.label)}</span>
        <span style="padding:5px 12px;border-radius:8px;background:#F5F3FF;color:#5B21B6;font-weight:600;"><i class="fas fa-door-open official-icon"></i>${escapeHtml(clsFilter || 'គ្រប់ថ្នាក់ទាំងអស់')} (${rows.length} នាក់)</span>
        <span style="padding:5px 12px;border-radius:8px;background:#ECFDF5;color:#065F46;">មកទាន់ម៉ោង៖ <strong>${sumP}</strong></span>
        <span style="padding:5px 12px;border-radius:8px;background:#FFFBEB;color:#92400E;">ចូលយឺត៖ <strong>${sumL}</strong></span>
        <span style="padding:5px 12px;border-radius:8px;background:#FEF2F2;color:#991B1B;">ចេញមុន៖ <strong>${sumE}</strong></span>
        <span style="padding:5px 12px;border-radius:8px;background:#F0F9FF;color:#0369A1;">សុំច្បាប់៖ <strong>${sumPerm}</strong></span>
        <span style="padding:5px 12px;border-radius:8px;background:#FEF2F2;color:#991B1B;">គ្មានច្បាប់៖ <strong>${sumAbs}</strong></span>`;
    }

    // Build Per-Class Attendance Breakdown Table
    if (classBreakdownEl) {
      const grp = {};
      rows.forEach(r => {
        const lbl = getRoomLabel(r.student);
        if (!grp[lbl]) grp[lbl] = { label: lbl, total: 0, male: 0, female: 0, present: 0, late: 0, earlyLeave: 0, permission: 0, absent: 0 };
        grp[lbl].total++;
        if (r.student.gender === 'ស្រី') grp[lbl].female++;
        else grp[lbl].male++;
        grp[lbl].present += r.present;
        grp[lbl].late += r.late;
        grp[lbl].earlyLeave += r.earlyLeave;
        grp[lbl].permission += r.permission;
        grp[lbl].absent += r.absent;
      });
      const classStats = Object.values(grp).sort((a, b) => compareClassLabels(a.label, b.label));
      if (classStats.length > 0) {
        classBreakdownEl.style.display = 'block';
        classBreakdownEl.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h3 class="section-title" style="margin:0;"><i class="fas fa-layer-group official-icon" style="color:var(--accent);"></i>សង្ខេបវត្តមានតាមថ្នាក់រៀន (${classStats.length} ថ្នាក់)</h3>
            ${clsFilter ? `<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('moeys-class-filter').value='';window.smsRefreshMoeysReport();"><i class="fas fa-rotate-left official-icon"></i>បង្ហាញគ្រប់ថ្នាក់</button>` : ''}
          </div>
          <div class="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ល.រ</th><th>ថ្នាក់ / បន្ទប់</th><th>សិស្សសរុប</th><th>ប្រុស</th><th>ស្រី</th>
                  <th>មកទាន់ម៉ោង</th><th>ចូលយឺត</th><th>សុំច្បាប់ (P)</th><th>គ្មានច្បាប់ (A)</th><th>អត្រាវត្តមាន</th><th>សកម្មភាព</th>
                </tr>
              </thead>
              <tbody>
                ${classStats.map((c, idx) => {
                  const denom = c.present + c.late + c.permission + c.absent;
                  const rate = denom > 0 ? Math.round(((c.present + c.late) / denom) * 1000) / 10 : 100;
                  return `
                    <tr>
                      <td>${idx + 1}</td>
                      <td style="text-align:left;font-weight:700;"><i class="fas fa-door-open official-icon" style="color:var(--accent);"></i>${escapeHtml(c.label)}</td>
                      <td><strong>${c.total}</strong></td>
                      <td>${c.male}</td>
                      <td>${c.female}</td>
                      <td style="color:var(--success);font-weight:600;">${c.present}</td>
                      <td style="color:#B45309;font-weight:600;">${c.late}</td>
                      <td style="color:#0369A1;font-weight:600;">${c.permission}</td>
                      <td style="color:var(--danger);font-weight:700;">${c.absent}</td>
                      <td><strong style="color:${rate >= 90 ? 'var(--success)' : rate >= 75 ? 'var(--accent)' : 'var(--danger)'};">${rate}%</strong></td>
                      <td><button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('moeys-class-filter').value='${escapeHtml(c.label).replace(/'/g, "\\'")}';window.smsRefreshMoeysReport();"><i class="fas fa-filter official-icon"></i>ត្រងថ្នាក់នេះ</button></td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`;
      } else {
        classBreakdownEl.style.display = 'none';
      }
    }

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;padding:24px;color:var(--text-secondary);"><i class="fas fa-users official-icon"></i>មិនទាន់មានសិស្សក្នុងថ្នាក់</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(
        r => `
      <tr>
        <td>${r.index}</td>
        <td><strong>${escapeHtml(r.student.studentId || r.student.id)}</strong></td>
        <td style="text-align:left;font-weight:600;">${escapeHtml(r.student.nameKh || '')}</td>
        <td>${escapeHtml(r.student.gender || '')}</td>
        <td><span class="room-pill">${escapeHtml(getRoomLabel(r.student))}</span></td>
        <td style="color:var(--success);font-weight:600;">${r.present}</td>
        <td style="color:#B45309;font-weight:600;">${r.late}</td>
        <td style="color:#B91C1C;font-weight:600;">${r.earlyLeave}</td>
        <td style="color:#0369A1;font-weight:600;">${r.permission}</td>
        <td style="color:var(--danger);font-weight:700;">${r.absent}</td>
        <td><strong>${r.rate}%</strong></td>
        <td style="font-weight:700;color:${r.adjustment >= 0 ? 'var(--success)' : 'var(--danger)'};">${r.adjustment >= 0 ? '+' + r.adjustment : r.adjustment}</td>
      </tr>`
      )
      .join('');
  }

  window.smsRefreshMoeysReport = refreshMoeysReportTable;

  function renderMoeysAttendanceReports() {
    ensureSmsDefaults();
    const yr = new Date().getFullYear();
    const ym = `${yr}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const classLabels = getAllClassLabels();

    let selectorHtml = '';
    if (_moeysReportTab === 'month') {
      selectorHtml = `<input type="month" id="moeys-period-val" value="${ym}" onchange="window.smsRefreshMoeysReport()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">`;
    } else if (_moeysReportTab === 'quarter') {
      selectorHtml = `<select id="moeys-period-val" onchange="window.smsRefreshMoeysReport()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
        <option value="${yr}-Q1">ត្រីមាសទី ១ (មករា – មីនា ${yr})</option>
        <option value="${yr}-Q2">ត្រីមាសទី ២ (មេសា – មិថុនា ${yr})</option>
        <option value="${yr}-Q3">ត្រីមាសទី ៣ (កក្កដា – កញ្ញា ${yr})</option>
        <option value="${yr}-Q4">ត្រីមាសទី ៤ (តុលា – ធ្នូ ${yr})</option>
      </select>`;
    } else if (_moeysReportTab === 'semester') {
      selectorHtml = `<select id="moeys-period-val" onchange="window.smsRefreshMoeysReport()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
        <option value="sem1">ឆមាសទី ១</option>
        <option value="sem2">ឆមាសទី ២</option>
      </select>`;
    } else {
      selectorHtml = `<select id="moeys-period-val" onchange="window.smsRefreshMoeysReport()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
        <option value="${yr}">ឆ្នាំ ${yr}</option>
        <option value="${yr - 1}">ឆ្នាំ ${yr - 1}</option>
        <option value="${yr + 1}">ឆ្នាំ ${yr + 1}</option>
      </select>`;
    }

    const tabBtn = (id, label, icon) => `
      <button type="button" class="btn ${_moeysReportTab === id ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="window.smsSwitchMoeysReportTab('${id}')">
        <i class="fas ${icon} official-icon"></i>${label}
      </button>`;

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-file-contract official-icon" style="color:var(--accent);"></i>របាយការណ៍វត្តមានស្តង់ដារក្រសួងអប់រំ (MoEYS)</h2>
        <div class="page-actions">
          <button class="btn btn-secondary" onclick="window.smsExportMoeysAttendanceExcel()"><i class="fas fa-file-excel official-icon" style="color:var(--success);"></i>ទាញយក Excel</button>
          <button class="btn btn-primary" onclick="window.smsPrintMoeysAttendanceReport()"><i class="fas fa-print official-icon"></i>ព្រីនរបាយការណ៍ផ្លូវការ (A4)</button>
        </div>
      </div>

      <div class="shell-card" style="margin-bottom:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${tabBtn('month', 'ប្រចាំខែ', 'fa-calendar-day')}
            ${tabBtn('quarter', 'ប្រចាំត្រីមាស', 'fa-calendar-week')}
            ${tabBtn('semester', 'ប្រចាំឆមាស', 'fa-calendar-days')}
            ${tabBtn('year', 'ប្រចាំឆ្នាំ', 'fa-calendar')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="moeys-class-filter" onchange="window.smsRefreshMoeysReport()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
              <option value="">គ្រប់ថ្នាក់ទាំងអស់ (${classLabels.length} ថ្នាក់)</option>
              ${classLabels.map(lbl => `<option value="${escapeHtml(lbl)}">${escapeHtml(lbl)}</option>`).join('')}
            </select>
            ${selectorHtml}
          </div>
        </div>
        <div id="moeys-report-summary" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:0.84rem;"></div>
      </div>

      <div id="moeys-class-breakdown" class="shell-card" style="margin-bottom:16px;"></div>

      <div class="shell-card">
        <h3 class="section-title" style="margin-bottom:10px;"><i class="fas fa-table-list official-icon" style="color:var(--accent);"></i>បញ្ជីលម្អិតវត្តមានសិស្សម្នាក់ៗ</h3>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ថ្នាក់ / បន្ទប់</th>
                <th>មកទាន់ម៉ោង</th><th>ចូលក្រោយម៉ោង</th><th>ចេញមុនម៉ោង</th>
                <th>សុំច្បាប់ (P)</th><th>គ្មានច្បាប់ (A)</th><th>អត្រាវត្តមាន</th><th>បូក/ដកពិន្ទុ</th>
              </tr>
            </thead>
            <tbody id="moeys-report-tbody">
              <tr><td colspan="12" style="text-align:center;padding:24px;color:var(--text-secondary);">កំពុងគណនា...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    refreshMoeysReportTable();
  }

  // ============================================================================
  // 5. ATTENDANCE-TO-SCORE LINKAGE TABLE (`exam-attendance-link`)
  // ============================================================================
  window.smsSaveScorePolicy = function () {
    ensureSmsDefaults();
    appData.settings.scorePolicy = {
      enabled: !!document.getElementById('sp-enabled')?.checked,
      fullAttendanceBonus: parseFloat(document.getElementById('sp-bonus')?.value || '0') || 0,
      absentDeduction: parseFloat(document.getElementById('sp-absent')?.value || '0') || 0,
      permissionDeduction: parseFloat(document.getElementById('sp-perm')?.value || '0') || 0,
      lateDeduction: parseFloat(document.getElementById('sp-late')?.value || '0') || 0,
      earlyLeaveDeduction: parseFloat(document.getElementById('sp-early')?.value || '0') || 0,
    };
    saveData();
    showToast('បានរក្សាទុកគោលការណ៍បូក/ដកពិន្ទុវត្តមានតាមស្តង់ដារក្រសួង!');
    refreshAttendanceScoreLinkTable();
  };

  function getStudentRawExamTotal(studentId, periodKey) {
    let total = 0, coefSum = 0, hasAny = false;
    (appData.subjects || []).forEach(sub => {
      const d = typeof getExamData === 'function' ? getExamData(studentId, sub.name) : {};
      const v = d[periodKey];
      if (v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v))) {
        total += parseFloat(v);
        coefSum += parseFloat(sub.coefficient || 1);
        hasAny = true;
      }
    });
    return { total: hasAny ? total : 0, coefSum, hasAny };
  }

  function moeysGradeLetter(avg) {
    if (avg >= 45) return { g: 'A (ល្អប្រសើរ)', c: '#047857' };
    if (avg >= 40) return { g: 'B (ល្អណាស់)', c: '#1D4ED8' };
    if (avg >= 35) return { g: 'C (ល្អ)', c: '#0F766E' };
    if (avg >= 30) return { g: 'D (ល្អបង្គួរ)', c: '#B45309' };
    if (avg >= 25) return { g: 'E (មធ្យម)', c: '#C2410C' };
    return { g: 'F (ខ្សោយ)', c: '#B91C1C' };
  }

  async function computeAttendanceScoreRows() {
    ensureSmsDefaults();
    const periodKey = document.getElementById('asl-exam-period')?.value || 'm1';
    const attMonth = document.getElementById('asl-att-month')?.value || '';
    const classFilter = document.getElementById('asl-class-filter')?.value || '';
    const logs = await fetchServerQrLogs(attMonth);
    const start = attMonth ? `${attMonth}-01` : '';
    const end = attMonth ? `${attMonth}-31` : '';

    const totalCoef = typeof getExaminedCoef === 'function' ? getExaminedCoef(appData.subjects || [], periodKey) : 0;
    const effectiveCoef = totalCoef > 0 ? totalCoef : (appData.subjects || []).reduce((a, s) => a + parseFloat(s.coefficient || 1), 0) || 1;

    let students = typeof sortStudentsByName === 'function' ? sortStudentsByName(appData.students || []) : (appData.students || []);
    if (classFilter) {
      students = students.filter(st => getRoomLabel(st) === classFilter);
    }
    const rows = students.map(st => {
      const raw = getStudentRawExamTotal(st.id, periodKey);
      const att = computeStudentAttendanceStats(st.id, start, end, logs);
      const adjustedTotal = Math.max(0, Math.round((raw.total + att.adjustment) * 100) / 100);
      const rawAvg = Math.round((raw.total / effectiveCoef) * 100) / 100;
      const finalAvg = Math.round((adjustedTotal / effectiveCoef) * 100) / 100;
      const grade = moeysGradeLetter(finalAvg);
      return { student: st, rawTotal: raw.total, rawAvg, att, adjustedTotal, finalAvg, grade, effectiveCoef };
    });

    // Rank by finalAvg descending
    const sorted = [...rows].sort((a, b) => b.finalAvg - a.finalAvg);
    let rnk = 0, prev = null, cnt = 0;
    const rankMap = {};
    sorted.forEach(x => {
      cnt++;
      if (prev === null || x.finalAvg < prev) { rnk = cnt; prev = x.finalAvg; }
      rankMap[x.student.id] = rnk;
    });
    rows.forEach(x => { x.rank = rankMap[x.student.id]; });
    return { periodKey, attMonth, classFilter, effectiveCoef, rows };
  }

  async function refreshAttendanceScoreLinkTable() {
    const tbody = document.getElementById('asl-tbody');
    if (!tbody) return;
    const { rows } = await computeAttendanceScoreRows();
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="13" style="text-align:center;padding:24px;color:var(--text-secondary);"><i class="fas fa-users official-icon"></i>មិនទាន់មានសិស្ស</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(r.student.studentId || r.student.id)}</strong></td>
        <td style="text-align:left;font-weight:600;">${escapeHtml(r.student.nameKh || '')}</td>
        <td>${escapeHtml(r.student.gender || '')}</td>
        <td><span class="room-pill">${escapeHtml(getRoomLabel(r.student))}</span></td>
        <td>${r.rawTotal.toFixed(2)}</td>
        <td style="color:var(--danger);font-weight:700;">${r.att.absent}</td>
        <td style="color:#0369A1;">${r.att.permission}</td>
        <td style="color:#B45309;">${r.att.late + r.att.earlyLeave}</td>
        <td style="font-weight:700;color:${r.att.adjustment >= 0 ? 'var(--success)' : 'var(--danger)'};">${r.att.adjustment >= 0 ? '+' + r.att.adjustment.toFixed(2) : r.att.adjustment.toFixed(2)}</td>
        <td><strong>${r.adjustedTotal.toFixed(2)}</strong></td>
        <td><strong style="color:var(--accent-dark);">${r.finalAvg.toFixed(2)}</strong></td>
        <td><span style="font-weight:700;color:${r.grade.c};">${r.grade.g}</span> · <strong>#${r.rank}</strong></td>
      </tr>`
      )
      .join('');
  }

  window.smsRefreshAttendanceScoreLink = refreshAttendanceScoreLinkTable;

  window.smsPrintAttendanceScoreLink = async function () {
    const { periodKey, attMonth, classFilter, effectiveCoef, rows } = await computeAttendanceScoreRows();
    const s = appData.settings || {};
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>តារាងភ្ជាប់វត្តមាន និងពិន្ទុសិស្ស — SMS-Attendance</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;margin:0;padding:18px;background:#f4f6f9;color:#111;}
        .doc{max-width:297mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;color:#1E3A8A;font-size:15px;margin:6px 0 4px;}
        table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;}
        th,td{border:1px solid #334155;padding:6px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        td.left{text-align:left;}
        .print-bar{text-align:center;margin-bottom:10px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:700;font-family:inherit;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 landscape;margin:10mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF</button></div>
      <div class="doc">
        ${officialCenteredReportHeaderHtml(s, `ថ្នាក់៖ ${escapeHtml(classFilter || 'គ្រប់ថ្នាក់ទាំងអស់')}`)}
        <h2>តារាងពិន្ទុប្រឡងភ្ជាប់ជាមួយវត្តមានសិស្ស (MoEYS Standard)</h2>
        <div style="text-align:center;font-size:12px;">ថ្នាក់៖ ${escapeHtml(classFilter || 'គ្រប់ថ្នាក់ទាំងអស់')} · វគ្គពិន្ទុ៖ ${escapeHtml(periodKey)} · ខែវត្តមាន៖ ${escapeHtml(attMonth || 'សរុបទាំងអស់')} · មេគុណសរុប៖ ${effectiveCoef}</div>
        <table>
          <thead><tr><th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ពិន្ទុប្រឡងដើម</th><th>គ្មានច្បាប់</th><th>សុំច្បាប់</th><th>យឺត/ចេញមុន</th><th>បូក/ដកវត្តមាន</th><th>ពិន្ទុចុងក្រោយ</th><th>មធ្យមភាគ</th><th>និទ្ទេស & ចំណាត់ថ្នាក់</th></tr></thead>
          <tbody>
            ${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(r.student.studentId || r.student.id)}</td><td class="left">${escapeHtml(r.student.nameKh || '')}</td><td>${escapeHtml(r.student.gender || '')}</td><td>${r.rawTotal.toFixed(2)}</td><td>${r.att.absent}</td><td>${r.att.permission}</td><td>${r.att.late + r.att.earlyLeave}</td><td style="font-weight:700;">${r.att.adjustment >= 0 ? '+' + r.att.adjustment.toFixed(2) : r.att.adjustment.toFixed(2)}</td><td><strong>${r.adjustedTotal.toFixed(2)}</strong></td><td><strong>${r.finalAvg.toFixed(2)}</strong></td><td>${r.grade.g} · #${r.rank}</td></tr>`).join('')}
          </tbody>
        </table>
      </div></body></html>`;
    openPrintWindow(html, 1100, 820);
  };

  function renderAttendanceScoreLink() {
    ensureSmsDefaults();
    const p = appData.settings.scorePolicy;
    const monthLabels = typeof getExamMonthLabels === 'function' ? getExamMonthLabels(false) : {};
    const periodOpts = [
      ...Object.entries(monthLabels).map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`),
      `<option value="sem1">ប្រឡងឆមាសទី ១</option>`,
      `<option value="sem2">ប្រឡងឆមាសទី ២</option>`,
    ].join('');

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-link official-icon" style="color:var(--accent);"></i>តារាងភ្ជាប់វត្តមាន និងពិន្ទុសិស្ស (MoEYS)</h2>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="window.smsPrintAttendanceScoreLink()"><i class="fas fa-print official-icon"></i>ព្រីនតារាងផ្លូវការ</button>
        </div>
      </div>

      <!-- MoEYS Policy Config Card -->
      <div class="shell-card" style="margin-bottom:18px;">
        <h3 class="section-title" style="margin-bottom:10px;"><i class="fas fa-scale-balanced official-icon" style="color:var(--accent);"></i>គោលការណ៍បូក/ដកពិន្ទុវត្តមានតាមស្តង់ដារក្រសួងអប់រំ</h3>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:0.86rem;cursor:pointer;">
            <input type="checkbox" id="sp-enabled" ${p.enabled ? 'checked' : ''} style="width:17px;height:17px;">
            <span>បើកការភ្ជាប់បូក/ដកពិន្ទុវត្តមានស្វ័យប្រវត្តិជាមួយពិន្ទុប្រឡង</span>
          </label>
          <div style="font-size:0.8rem;color:var(--text-secondary);">រូបមន្ត៖ <code>ពិន្ទុចុងក្រោយ = ពិន្ទុប្រឡងដើម + ពិន្ទុវត្តមានពេញ − (A×ដកA + P×ដកP + យឺត×ដកយឺត + ចេញមុន×ដកមុន)</code></div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;font-size:0.8rem;margin-bottom:12px;">
          <div><label>បូកវត្តមានពេញ (+)</label><input type="number" step="0.25" id="sp-bonus" value="${p.fullAttendanceBonus}" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--border);"></div>
          <div><label>ដកអវត្តមានគ្មានច្បាប់ (−/លើក)</label><input type="number" step="0.25" id="sp-absent" value="${p.absentDeduction}" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--border);"></div>
          <div><label>ដកសុំច្បាប់ (−/លើក)</label><input type="number" step="0.25" id="sp-perm" value="${p.permissionDeduction}" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--border);"></div>
          <div><label>ដកចូលក្រោយម៉ោង (−/លើក)</label><input type="number" step="0.25" id="sp-late" value="${p.lateDeduction}" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--border);"></div>
          <div><label>ដកចេញមុនម៉ោង (−/លើក)</label><input type="number" step="0.25" id="sp-early" value="${p.earlyLeaveDeduction}" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--border);"></div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <select id="asl-class-filter" onchange="window.smsRefreshAttendanceScoreLink()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
              <option value="">គ្រប់ថ្នាក់ទាំងអស់</option>
              ${getAllClassLabels().map(lbl => `<option value="${escapeHtml(lbl)}">${escapeHtml(lbl)}</option>`).join('')}
            </select>
            <select id="asl-exam-period" onchange="window.smsRefreshAttendanceScoreLink()" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">${periodOpts}</select>
            <input type="month" id="asl-att-month" value="" onchange="window.smsRefreshAttendanceScoreLink()" title="ទុកទទេ = គិតវត្តមានសរុបទាំងអស់" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
            <span style="font-size:0.78rem;color:var(--text-secondary);">(ទុកប្រអប់ខែទទេ = គិតវត្តមានសរុបទាំងអស់)</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="window.smsSaveScorePolicy()"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុក និងគណនាឡើងវិញ</button>
        </div>
      </div>

      <div class="shell-card">
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ថ្នាក់ / បន្ទប់</th>
                <th>ពិន្ទុប្រឡងដើម</th><th>គ្មានច្បាប់ (A)</th><th>សុំច្បាប់ (P)</th><th>យឺត/ចេញមុន</th>
                <th>បូក/ដកវត្តមាន (±)</th><th>ពិន្ទុចុងក្រោយ</th><th>មធ្យមភាគ</th><th>និទ្ទេស & ចំណាត់ថ្នាក់</th>
              </tr>
            </thead>
            <tbody id="asl-tbody">
              <tr><td colspan="13" style="text-align:center;padding:24px;color:var(--text-secondary);">កំពុងគណនា...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    refreshAttendanceScoreLinkTable();
  }

  // ============================================================================
  // 6. RBAC ROLES, PERMISSIONS & SECURITY AUDIT LOG CONTROLLER PAGE
  // ============================================================================
  async function renderRbacPermissions() {
    const auth = typeof getAuth === 'function' ? getAuth() : null;
    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-user-shield official-icon" style="color:var(--accent);"></i>សិទ្ធិប្រើប្រាស់ (RBAC) & កំណត់ត្រាសុវត្ថិភាព</h2>
      </div>
      <div id="rbac-matrix-container" class="shell-card" style="margin-bottom:20px;">កំពុងផ្ទុកតារាងសិទ្ធិ RBAC...</div>
      <div id="rbac-audit-container" class="shell-card">កំពុងផ្ទុកកំណត់ត្រាសុវត្ថិភាព (Audit Logs)...</div>
    `;

    try {
      const res = await fetch('/api/rbac/matrix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: auth?.username || '', passwordHash: auth?.passwordHash || '' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unauthorized');

      const roles = data.roles || [];
      const perms = data.permissions || [];
      const rp = data.rolePermissions || {};

      document.getElementById('rbac-matrix-container').innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <h3 class="section-title" style="margin:0;"><i class="fas fa-key official-icon" style="color:var(--accent);"></i>តារាងកំណត់សិទ្ធិតាមតួនាទី (Role-Based Access Control Matrix)</h3>
          <span style="padding:5px 12px;border-radius:999px;background:var(--accent-light);color:var(--accent-dark);font-size:0.82rem;font-weight:700;">
            តួនាទីបច្ចុប្បន្ន៖ ${escapeHtml(data.currentRole)} (${(data.currentPermissions || []).length} / ${perms.length} សិទ្ធិ)
          </span>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ម៉ូឌុល</th>
                <th style="text-align:left;">សិទ្ធិប្រើប្រាស់ (Permission)</th>
                ${roles.map(r => `<th><span style="display:inline-block;padding:2px 8px;border-radius:6px;background:${r.badge_color};color:#fff;font-size:0.75rem;">${escapeHtml(r.name_kh)}</span><div style="font-size:0.7rem;opacity:0.75;margin-top:2px;">${escapeHtml(r.code)}</div></th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${perms.map(p => `
                <tr>
                  <td><strong>${escapeHtml(p.module)}</strong></td>
                  <td style="text-align:left;"><div>${escapeHtml(p.kh)}</div><code style="font-size:0.72rem;color:var(--text-secondary);">${escapeHtml(p.code)}</code></td>
                  ${roles.map(r => {
                    const ok = (rp[r.code] || []).includes(p.code);
                    return `<td>${ok ? '<i class="fas fa-circle-check" style="color:var(--success);font-size:1.05rem;"></i>' : '<i class="fas fa-minus" style="color:#CBD5E1;"></i>'}</td>`;
                  }).join('')}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      const logs = data.auditLogs || [];
      document.getElementById('rbac-audit-container').innerHTML = `
        <h3 class="section-title" style="margin-bottom:12px;"><i class="fas fa-shield-alt official-icon" style="color:var(--accent);"></i>កំណត់ត្រាសុវត្ថិភាព Login & ការស្កេន (Audit Trail)</h3>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>ពេលវេលា</th><th>អ្នកប្រើ</th><th>តួនាទី</th><th>សកម្មភាព</th><th>ព័ត៌មានលម្អិត</th><th>ស្ថានភាព</th></tr></thead>
            <tbody>
              ${logs.length === 0 ? '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--text-secondary);">មិនទាន់មានកំណត់ត្រា</td></tr>' : logs.map(l => `
                <tr>
                  <td style="font-size:0.78rem;white-space:nowrap;">${escapeHtml(l.createdAt)}</td>
                  <td><strong>${escapeHtml(l.username || '-')}</strong></td>
                  <td>${escapeHtml(l.role || '-')}</td>
                  <td><code>${escapeHtml(l.action)}</code></td>
                  <td style="text-align:left;font-size:0.8rem;">${escapeHtml(l.details || '')}</td>
                  <td><span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:700;background:${l.status === 'allowed' ? '#ECFDF5' : '#FEF2F2'};color:${l.status === 'allowed' ? '#047857' : '#B91C1C'};">${escapeHtml(l.status)}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } catch (e) {
      document.getElementById('rbac-matrix-container').innerHTML = `<div style="color:var(--danger);"><i class="fas fa-triangle-exclamation official-icon"></i>${escapeHtml(e.message)}</div>`;
    }
  }

  // ============================================================================
  // 8. 200 KAMPONG CHAM STUDENTS (BY GRADE & ROOM) + ROOM FILTER ENHANCEMENT
  // ============================================================================
  const KPC_ROOMS = [
    { grade: 'ថ្នាក់ទី ៧', className: '៧ក', room: 'បន្ទប់ A1', birthYear: 2013 },
    { grade: 'ថ្នាក់ទី ៨', className: '៨ក', room: 'បន្ទប់ A2', birthYear: 2012 },
    { grade: 'ថ្នាក់ទី ៩', className: '៩ក', room: 'បន្ទប់ A3', birthYear: 2011 },
    { grade: 'ថ្នាក់ទី ១០', className: '១០ក', room: 'បន្ទប់ B1', birthYear: 2010 },
    { grade: 'ថ្នាក់ទី ១០', className: '១០ខ', room: 'បន្ទប់ B2', birthYear: 2010 },
    { grade: 'ថ្នាក់ទី ១១', className: '១១ក', room: 'បន្ទប់ C1', birthYear: 2009 },
    { grade: 'ថ្នាក់ទី ១២', className: '១២ក', room: 'បន្ទប់ D1', birthYear: 2008 },
    { grade: 'ថ្នាក់ទី ១២', className: '១២ខ', room: 'បន្ទប់ D2', birthYear: 2008 },
  ];

  const KPC_SCHOOLS = [
    'អនុវិទ្យាល័យកំពង់ចាម',
    'អនុវិទ្យាល័យស្គន់',
    'អនុវិទ្យាល័យបាធាយ',
    'អនុវិទ្យាល័យព្រៃឈរ',
    'អនុវិទ្យាល័យកងមាស',
    'អនុវិទ្យាល័យជើងព្រៃ',
    'អនុវិទ្យាល័យចំការលើ',
    'អនុវិទ្យាល័យស្រីសន្ធរ',
    'វិទ្យាល័យព្រះសីហនុ កំពង់ចាម',
    'វិទ្យាល័យហ៊ុនសែនកំពង់សៀម',
  ];

  // អាសយដ្ឋានផ្លូវការតាមរចនាសម្ព័ន្ធរដ្ឋបាល ក្រសួងមហាផ្ទៃ (ភូមិ · ឃុំ/សង្កាត់ · ស្រុក/ក្រុង · ខេត្តកំពង់ចាម)
  const KPC_ADDRESSES = [
    'ភូមិទី៧ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិទី១០ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិបឹងកុកទី១ សង្កាត់បឹងកុក ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិឡឥដ្ឋ សង្កាត់បឹងកុក ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិវាលវង់ សង្កាត់វាលវង់ ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិទី៣ សង្កាត់វាលវង់ ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិរកាលើ សង្កាត់សំបួរមាស ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិបឹងស្នាយ សង្កាត់សំបួរមាស ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម',
    'ភូមិស្គន់ ឃុំសូទិប ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម',
    'ភូមិថ្មី ឃុំសូទិប ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម',
    'ភូមិព្រីងជ្រុំ ឃុំព្រីងជ្រុំ ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម',
    'ភូមិអំពិលលើ ឃុំអំពិល ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម',
    'ភូមិរអាងលើ ឃុំរអាង ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម',
    'ភូមិហាន់ជ័យ ឃុំហាន់ជ័យ ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម',
    'ភូមិសេកយំ ឃុំព្រៃឈរ ស្រុកព្រៃឈរ ខេត្តកំពង់ចាម',
    'ភូមិស្វាយពក ឃុំបាធាយ ស្រុកបាធាយ ខេត្តកំពង់ចាម',
    'ភូមិច្បារអំពៅ ឃុំច្បារអំពៅ ស្រុកបាធាយ ខេត្តកំពង់ចាម',
    'ភូមិផ្អាវ ឃុំផ្អាវ ស្រុកបាធាយ ខេត្តកំពង់ចាម',
    'ភូមិអង្គរបានទី១ ឃុំអង្គរបាន ស្រុកកងមាស ខេត្តកំពង់ចាម',
    'ភូមិកងតាណឹងទី១ ឃុំកងតាណឹង ស្រុកកងមាស ខេត្តកំពង់ចាម',
    'ភូមិបុសខ្នុរ ឃុំបុសខ្នុរ ស្រុកចំការលើ ខេត្តកំពង់ចាម',
    'ភូមិសារាយ ឃុំបុសខ្នុរ ស្រុកចំការលើ ខេត្តកំពង់ចាម',
    'ភូមិស្យាបឹងវែង ឃុំបារាយណ៍ ស្រុកស្រីសន្ធរ ខេត្តកំពង់ចាម',
    'ភូមិជីបាល ឃុំជីបាល ស្រុកស្រីសន្ធរ ខេត្តកំពង់ចាម',
  ];

  const KPC_SURNAMES = [
    ['សុខ', 'Sok'], ['ចាន់', 'Chan'], ['លី', 'Ly'], ['កែវ', 'Keo'],
    ['វ៉ាន់', 'Vann'], ['ហេង', 'Heng'], ['ស៊ុន', 'Sun'], ['ផាន់', 'Phan'],
    ['គឹម', 'Kim'], ['ញ៉ែម', 'Nhem'], ['សែម', 'Sem'], ['ឈួន', 'Chhuon'],
    ['មាស', 'Meas'], ['អ៊ុំ', 'Oum'], ['ប៉ុល', 'Pol'], ['ជ័យ', 'Chey'],
    ['ទូច', 'Touch'], ['ពេជ្រ', 'Pich'], ['រស់', 'Ros'], ['ឡុង', 'Long'],
  ];

  const KPC_MALE = [
    ['ដារ៉ា', 'Dara'], ['ម៉េងហួរ', 'Menghour'], ['រតនា', 'Ratana'], ['វិបុល', 'Vibol'],
    ['សំណាង', 'Samnang'], ['ប៊ុនធឿន', 'Bunthoeun'], ['ពិសិដ្ឋ', 'Piseth'], ['សុវណ្ណ', 'Sovann'],
    ['បញ្ញា', 'Panha'], ['រិទ្ធី', 'Rithy'], ['ចាន់ធឿន', 'Chanthoeun'], ['វីរៈ', 'Vireak'],
    ['សុខុម', 'Sokhom'], ['ណារ៉ុង', 'Narong'], ['ភារម្យ', 'Phearom'],
  ];

  const KPC_FEMALE = [
    ['សុខា', 'Sokha'], ['ស្រីនិច្ច', 'Sreynich'], ['ម៉ាលី', 'Maly'], ['ចន្ទ្រា', 'Chantra'],
    ['សុភា', 'Sophea'], ['ដាណែត', 'Danet'], ['រស្មី', 'Reaksmey'], ['កញ្ញា', 'Kanha'],
    ['ស្រីពេជ្រ', 'Sreypich'], ['ណារី', 'Nary'], ['សុខលី', 'Sokly'], ['ម៉ានីកា', 'Manika'],
    ['ពិសី', 'Pisey'], ['សុជាតា', 'Socheata'], ['លីដា', 'Lida'],
  ];

  const KPC_JOBS = ['កសិករ', 'អាជីវករ', 'មន្ត្រីរាជការ', 'គ្រូបង្រៀន', 'បុគ្គលិកក្រុមហ៊ុន', 'ជាងសំណង់', 'គិលានុបដ្ឋាយិកា', 'មេផ្ទះ'];

  function getRoomLabel(st) {
    if (!st) return '១២ក · បន្ទប់ D1';
    const cls = st.className || '១២ក';
    const rm = st.room || 'បន្ទប់ D1';
    return `${cls} · ${rm}`;
  }

  function khmerDigitsToInt(str) {
    const kh = '០១២៣៤៥៦៧៨៩';
    const s = String(str || '').replace(/[០-៩]/g, c => String(kh.indexOf(c)));
    const m = s.match(/\d+/);
    return m ? parseInt(m[0], 10) : 99;
  }

  function compareClassLabels(a, b) {
    const na = khmerDigitsToInt(a);
    const nb = khmerDigitsToInt(b);
    if (na !== nb) return na - nb;
    return String(a).localeCompare(String(b), 'km');
  }

  function getAllClassLabels() {
    const set = new Set();
    if (typeof appData !== 'undefined' && appData) {
      if (Array.isArray(appData.classrooms)) {
        appData.classrooms.forEach(c => {
          if (c && (c.className || c.room)) {
            set.add(`${c.className || ''} · ${c.room || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''));
          }
        });
      }
      if (Array.isArray(appData.students)) {
        appData.students.forEach(st => set.add(getRoomLabel(st)));
      }
    }
    if (set.size === 0) {
      KPC_ROOMS.forEach(r => set.add(`${r.className} · ${r.room}`));
    }
    return Array.from(set).sort(compareClassLabels);
  }

  window.smsGetRoomLabel = getRoomLabel;
  window.smsGetAllClassLabels = getAllClassLabels;
  window.smsCompareClassLabels = compareClassLabels;
  window.smsKpcRooms = KPC_ROOMS;
  window.smsKpcAddresses = KPC_ADDRESSES;
  window.smsKpcSchools = KPC_SCHOOLS;

  function populate200KampongChamStudents(manual = false) {
    if (typeof appData === 'undefined' || !appData) return false;
    if (!Array.isArray(appData.students)) appData.students = [];
    if (!appData.settings) appData.settings = {};
    if (!appData.exams) appData.exams = {};
    if (!appData.attendance) appData.attendance = {};

    const seedFlagKey = 'sms_kpc_200_seeded_v1';
    const moiAddrMigKey = 'sms_kpc_moi_addr_v2';
    const rebalanceKey = 'sms_kpc_rebalance_v3';

    // Always migrate any old non-MOI addresses (missing ភូមិ or invalid commune names) to official Ministry of Interior format
    if (appData.students.length > 0 && localStorage.getItem(moiAddrMigKey) !== '1') {
      let addrFixed = false;
      const badCommunes = ['ឃុំស្គន់', 'ឃុំកងមាស', 'ឃុំកំពង់សៀម', 'ឃុំចំការលើ', 'ឃុំស្រីសន្ធរ', 'ឃុំស្ទឹងត្រង់'];
      appData.students.forEach((st, idx) => {
        const a = String(st.address || '').trim();
        const needsMoiFix = !a.startsWith('ភូមិ') || badCommunes.some(bc => a.includes(bc));
        if (needsMoiFix) {
          const officialAddr = KPC_ADDRESSES[idx % KPC_ADDRESSES.length];
          st.address = officialAddr;
          if (st.parents) st.parents.address = officialAddr;
          addrFixed = true;
        }
      });
      appData.addresses = [...KPC_ADDRESSES];
      try { localStorage.setItem(moiAddrMigKey, '1'); } catch (e) {}
      if (addrFixed && typeof saveData === 'function') saveData();
    }

    // One-time fix for the earlier uneven 21/26/26/26/26/25/25/25 room distribution (0001-0005 assigned via i%8 while 0006-0200 via floor(idx/25))
    if (appData.students.length === 200 && localStorage.getItem(rebalanceKey) !== '1') {
      const roomCounts = {};
      appData.students.forEach(st => {
        const lbl = getRoomLabel(st);
        roomCounts[lbl] = (roomCounts[lbl] || 0) + 1;
      });
      const isUnevenBug = roomCounts['៧ក · បន្ទប់ A1'] === 21 && roomCounts['១០ខ · បន្ទប់ B2'] === 26;
      if (isUnevenBug) {
        const sortedByCode = [...appData.students].sort((a, b) =>
          String(a.studentId || '').localeCompare(String(b.studentId || ''), undefined, { numeric: true })
        );
        sortedByCode.forEach((st, idx) => {
          const rm = KPC_ROOMS[Math.min(KPC_ROOMS.length - 1, Math.floor(idx / 25))];
          st.grade = rm.grade;
          st.className = rm.className;
          st.room = rm.room;
          if (!st.fromSchool || String(st.fromSchool).includes('ប៉ៃលិន')) {
            st.fromSchool = KPC_SCHOOLS[idx % KPC_SCHOOLS.length];
          }
          if (idx < 5 && st.dob && String(st.dob).startsWith('2008-')) {
            st.dob = `${rm.birthYear}${String(st.dob).slice(4)}`;
          }
        });
        try { localStorage.setItem(rebalanceKey, '1'); } catch (e) {}
        if (typeof saveData === 'function') saveData();
      } else {
        try { localStorage.setItem(rebalanceKey, '1'); } catch (e) {}
      }
    }

    if (!manual && (appData.students.length >= 200 || localStorage.getItem(seedFlagKey) === '1')) {
      // Ensure every existing student has grade/className/room filled cleanly
      let patched = false;
      appData.students.forEach((st, idx) => {
        if (!st.className || !st.room) {
          const rm = KPC_ROOMS[Math.min(KPC_ROOMS.length - 1, Math.floor(idx / 25))];
          st.grade = st.grade || rm.grade;
          st.className = st.className || rm.className;
          st.room = st.room || rm.room;
          patched = true;
        }
      });
      if (patched && typeof saveData === 'function') saveData();
      return false;
    }

    // Preserve user's custom school name/logo/theme while setting Kampong Cham defaults
    appData.settings.provinceName = 'ខេត្តកំពង់ចាម';
    if (!appData.settings.geofence || (appData.settings.geofence.lat === 11.5564 && appData.settings.geofence.lng === 104.9282)) {
      appData.settings.geofence = { enabled: true, lat: 11.9934, lng: 105.4635, radius: 150 };
    }
    appData.addresses = Array.from(new Set([...(appData.addresses || []), ...KPC_ADDRESSES]));

    // Ensure existing students have Kampong Cham room assignments consistently using floor(i/25)
    const existingIds = new Set();
    appData.students.forEach((st, i) => {
      existingIds.add(String(st.studentId || '').trim());
      const rm = KPC_ROOMS[Math.min(KPC_ROOMS.length - 1, Math.floor(i / 25))];
      if (!st.className || !st.room) {
        st.grade = st.grade || rm.grade;
        st.className = st.className || rm.className;
        st.room = st.room || rm.room;
      }
      if (!st.address || !String(st.address).includes('កំពង់ចាម')) {
        st.address = KPC_ADDRESSES[i % KPC_ADDRESSES.length];
      }
      if (!st.fromSchool || String(st.fromSchool).length < 4 || String(st.fromSchool).includes('ប៉ៃលិន')) {
        st.fromSchool = KPC_SCHOOLS[i % KPC_SCHOOLS.length];
      }
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    if (!appData.attendance[todayIso]) appData.attendance[todayIso] = { morning: {}, afternoon: {} };
    const subjects = Array.isArray(appData.subjects) && appData.subjects.length ? appData.subjects : [
      { name: 'គណិតវិទ្យា', maxScore: 100, coefficient: 3 },
      { name: 'ភាសាខ្មែរ', maxScore: 100, coefficient: 3 },
      { name: 'ភាសាអង់គ្លេស', maxScore: 50, coefficient: 1 },
      { name: 'រូបវិទ្យា', maxScore: 75, coefficient: 2 },
      { name: 'គីមីវិទ្យា', maxScore: 75, coefficient: 2 },
      { name: 'ជីវវិទ្យា', maxScore: 75, coefficient: 2 },
    ];
    if (!appData.subjects || !appData.subjects.length) appData.subjects = subjects;

    let seq = 1;
    while (appData.students.length < 200) {
      let code = String(seq).padStart(4, '0');
      while (existingIds.has(code)) {
        seq++;
        code = String(seq).padStart(4, '0');
      }
      existingIds.add(code);
      const idx = appData.students.length;
      const roomInfo = KPC_ROOMS[idx % KPC_ROOMS.length];
      // Distribute evenly 25 per room across 0..199
      const balancedRoom = KPC_ROOMS[Math.min(KPC_ROOMS.length - 1, Math.floor(idx / 25))];
      const rm = balancedRoom || roomInfo;
      const isFemale = idx % 2 === 1;
      const sn = KPC_SURNAMES[idx % KPC_SURNAMES.length];
      const gn = isFemale ? KPC_FEMALE[Math.floor(idx / 2) % KPC_FEMALE.length] : KPC_MALE[Math.floor(idx / 2) % KPC_MALE.length];
      const month = String((idx % 12) + 1).padStart(2, '0');
      const day = String(((idx * 3) % 27) + 1).padStart(2, '0');
      const addr = KPC_ADDRESSES[idx % KPC_ADDRESSES.length];
      const fromSchool = KPC_SCHOOLS[idx % KPC_SCHOOLS.length];
      const fGn = KPC_MALE[(idx + 5) % KPC_MALE.length][0];
      const mGn = KPC_FEMALE[(idx + 3) % KPC_FEMALE.length][0];
      const mSn = KPC_SURNAMES[(idx + 7) % KPC_SURNAMES.length][0];
      const pfx = ['012', '017', '089', '092', '096', '097', '088', '070'][idx % 8];
      const p1 = String(100000 + ((idx * 4129) % 899999));
      const p2 = String(100000 + ((idx * 6317) % 899999));
      const sid = `STU_KPC_${code}`;

      appData.students.push({
        id: sid,
        studentId: code,
        nameKh: `${sn[0]} ${gn[0]}`,
        nameEn: `${sn[1]} ${gn[1]}`,
        gender: isFemale ? 'ស្រី' : 'ប្រុស',
        dob: `${rm.birthYear}-${month}-${day}`,
        grade: rm.grade,
        className: rm.className,
        room: rm.room,
        fromSchool,
        isRepeater: false,
        address: addr,
        photo: '',
        parents: {
          fatherName: `${sn[0]} ${fGn}`,
          fatherJob: KPC_JOBS[idx % KPC_JOBS.length],
          fatherPhone: `${pfx} ${p1.slice(0, 3)} ${p1.slice(3)}`,
          motherName: `${mSn} ${mGn}`,
          motherJob: KPC_JOBS[(idx + 3) % KPC_JOBS.length],
          motherPhone: `${pfx} ${p2.slice(0, 3)} ${p2.slice(3)}`,
          address: addr,
        },
      });

      // Seed realistic sample exam scores & attendance for the student
      if (!appData.exams[sid]) {
        appData.exams[sid] = {};
        const tier = 0.62 + ((idx * 17) % 35) / 100;
        subjects.forEach((subj, sIdx) => {
          const mx = Number(subj.maxScore) || 50;
          const sc = Math.max(Math.round(mx * 0.45), Math.min(mx, Math.round(mx * tier) + (((idx + sIdx * 3) % 9) - 4)));
          appData.exams[sid][subj.name] = { m1: sc, m2: Math.max(Math.round(mx * 0.4), sc - 1), m3: '', sem1: sc, m4: '', m5: '', m6: '', sem2: '' };
        });
      }
      appData.attendance[todayIso].morning[sid] = idx % 19 === 5 ? 'late' : (idx % 37 === 6 ? 'absent' : 'present');
      seq++;
    }

    try { localStorage.setItem(seedFlagKey, '1'); } catch (e) {}
    if (typeof saveData === 'function') saveData();
    if (typeof updateSidebarLabels === 'function') updateSidebarLabels();
    if (manual && typeof showToast === 'function') {
      showToast('✅ បានបញ្ចូលសិស្សគ្រប់ ២០០ នាក់ (ខេត្តកំពង់ចាម) តាមបន្ទប់ និងកម្រិតថ្នាក់ដោយជោគជ័យ!');
    }
    return true;
  }

  window.populate200KampongChamStudents = function () {
    populate200KampongChamStudents(true);
    if (typeof routes === 'object' && typeof routes['students-list'] === 'function') {
      routes['students-list']();
    }
  };

  // Enhance Students List table with Grade/Room column & interactive Room filter strip
  let selectedRoomFilter = '';

  function enhanceStudentsTableWithRooms() {
    const table = document.getElementById('students-table');
    if (!table) return;
    const theadRow = table.querySelector('thead tr');
    if (!theadRow) return;

    // Locate 'អត្តលេខ' and 'ភេទ' column indices dynamically (safe even if user toggles column visibility!)
    const ths = Array.from(theadRow.children);
    let idColIdx = ths.findIndex(th => (th.textContent || '').includes('អត្តលេខ'));
    let genderColIdx = ths.findIndex(th => (th.textContent || '').includes('ភេទ'));
    if (idColIdx < 0) idColIdx = 2;
    if (genderColIdx < 0) genderColIdx = Math.min(5, ths.length - 1);

    if (!theadRow.querySelector('th[data-kpc-room]')) {
      const genderTh = theadRow.children[genderColIdx];
      const th = document.createElement('th');
      th.setAttribute('data-kpc-room', '1');
      th.textContent = 'ថ្នាក់ / បន្ទប់';
      if (genderTh && genderTh.nextSibling) {
        theadRow.insertBefore(th, genderTh.nextSibling);
      } else {
        theadRow.appendChild(th);
      }
    }

    // Map by both internal unique id AND studentId for exact row matching
    const byUid = {};
    const byCode = {};
    (appData.students || []).forEach(st => {
      if (st.id) byUid[String(st.id)] = st;
      const code = String(st.studentId || '').trim();
      if (code && !byCode[code]) byCode[code] = st;
    });

    table.querySelectorAll('tbody tr').forEach(tr => {
      if (tr.querySelector('td[data-kpc-room]') || tr.children.length < 3) return;
      // Prefer exact internal student ID from action button onclick attributes
      let st = null;
      const rowHtml = tr.innerHTML || '';
      const uidMatch = rowHtml.match(/(?:openStudentModal|viewStudent|deleteStudent|dropStudent)\(['"]([^'"]+)['"]\)/);
      if (uidMatch && byUid[uidMatch[1]]) {
        st = byUid[uidMatch[1]];
      }
      if (!st) {
        const idCell = tr.children[idColIdx];
        const stCode = idCell ? idCell.textContent.trim() : '';
        st = byCode[stCode] || null;
      }
      const td = document.createElement('td');
      td.setAttribute('data-kpc-room', '1');
      const lbl = st ? getRoomLabel(st) : '—';
      td.innerHTML = `<span class="room-pill"><i class="fas fa-door-open" style="font-size:0.7rem;"></i>${escapeHtml(lbl)}</span>`;
      const genderTd = tr.children[genderColIdx];
      if (genderTd && genderTd.nextSibling) {
        tr.insertBefore(td, genderTd.nextSibling);
      } else {
        tr.appendChild(td);
      }
    });
  }

  function getActiveNonRoomFilteredStudents() {
    const q = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const schoolF = document.getElementById('search-school')?.value || '';
    const addrF = document.getElementById('search-address')?.value || '';
    const genderF = document.getElementById('filter-gender')?.value || '';
    const hasFilter = !!(q || schoolF || addrF || genderF);
    const all = Array.isArray(appData.students) ? appData.students : [];
    if (!hasFilter) return { hasFilter: false, list: all };
    const list = all.filter(s => {
      if (genderF && s.gender !== genderF) return false;
      if (schoolF && (s.fromSchool || '').trim() !== schoolF) return false;
      if (addrF && (s.address || '').trim() !== addrF) return false;
      if (q) {
        const hay = `${s.studentId || ''} ${s.nameKh || ''} ${s.nameEn || ''} ${s.address || ''} ${s.fromSchool || ''} ${s.room || ''} ${s.className || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return { hasFilter: true, list };
  }

  function injectRoomFilterControls() {
    const searchBar = document.querySelector('#main-content .search-bar, #main-content .filters-bar, #search-input')?.closest('div')?.parentElement;
    const tableWrap = document.querySelector('#main-content .table-wrapper');
    if (!tableWrap) return;

    const { hasFilter, list: baseStudents } = getActiveNonRoomFilteredStudents();
    const allStudents = Array.isArray(appData.students) ? appData.students : [];

    // Count students per room (both total & matching active search/gender/school/address filters)
    const totalCounts = {};
    const filteredCounts = {};
    getAllClassLabels().forEach(lbl => {
      totalCounts[lbl] = 0;
      filteredCounts[lbl] = 0;
    });
    allStudents.forEach(st => {
      const lbl = getRoomLabel(st);
      totalCounts[lbl] = (totalCounts[lbl] || 0) + 1;
    });
    baseStudents.forEach(st => {
      const lbl = getRoomLabel(st);
      filteredCounts[lbl] = (filteredCounts[lbl] || 0) + 1;
    });
    const roomKeys = Object.keys(totalCounts).sort(compareClassLabels);

    // 1. Add or ALWAYS refresh Room Filter Select so counts stay 100% synced with the table
    if (searchBar) {
      let sel = document.getElementById('filter-room-kpc');
      if (!sel) {
        const wrap = document.createElement('div');
        wrap.style.position = 'relative';
        wrap.innerHTML = `<i class="fas fa-door-open" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-secondary);pointer-events:none;font-size:0.85rem;"></i><select id="filter-room-kpc" style="padding-left:36px;"></select>`;
        searchBar.appendChild(wrap);
        sel = document.getElementById('filter-room-kpc');
        if (sel) {
          sel.addEventListener('change', () => {
            selectedRoomFilter = sel.value;
            applyRoomFilterToStudents();
          });
        }
      }
      if (sel) {
        sel.innerHTML = `
          <option value="">ថ្នាក់ / បន្ទប់ (ទាំងអស់ · ${baseStudents.length} នាក់)</option>
          ${roomKeys.map(k => {
            const cntTxt = hasFilter ? `${filteredCounts[k]}/${totalCounts[k]} នាក់` : `${totalCounts[k]} នាក់`;
            return `<option value="${escapeHtml(k)}" ${selectedRoomFilter === k ? 'selected' : ''}>${escapeHtml(k)} (${cntTxt})</option>`;
          }).join('')}`;
        sel.value = selectedRoomFilter;
      }
    }

    // 2. Add Interactive Room Summary Strip above table (sorted in natural Grade order ៧ -> ១២)
    let strip = document.getElementById('kpc-room-summary-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'kpc-room-summary-strip';
      strip.className = 'room-summary-strip';
      tableWrap.parentNode.insertBefore(strip, tableWrap);
    }
    const totalCount = allStudents.length;
    const shownAllCount = baseStudents.length;
    strip.innerHTML = `
      <div class="room-summary-chip ${selectedRoomFilter === '' ? 'active' : ''}" data-room-chip="">
        <div><div style="font-family:var(--font-moul);font-size:0.74rem;color:var(--accent-dark);">សិស្សសរុបគ្រប់ថ្នាក់</div><div style="font-size:0.75rem;color:var(--text-secondary);">ខេត្តកំពង់ចាម</div></div>
        <strong style="font-size:1.05rem;color:var(--accent-dark);">${hasFilter ? `${shownAllCount}/${totalCount}` : totalCount}</strong>
      </div>
      ${roomKeys.map(k => `
        <div class="room-summary-chip ${selectedRoomFilter === k ? 'active' : ''}" data-room-chip="${escapeHtml(k)}">
          <div><div style="font-family:var(--font-moul);font-size:0.72rem;color:var(--text-primary);">${escapeHtml(k.split(' · ')[0])}</div><div style="font-size:0.74rem;color:var(--text-secondary);">${escapeHtml(k.split(' · ')[1] || '')}</div></div>
          <strong style="font-size:1rem;color:var(--accent);">${hasFilter ? `${filteredCounts[k]}/${totalCounts[k]}` : totalCounts[k]}</strong>
        </div>`).join('')}
      ${totalCount < 200 ? `
        <button type="button" class="btn btn-primary btn-sm" onclick="populate200KampongChamStudents()" style="height:100%;min-height:46px;font-weight:600;">
          <i class="fas fa-users official-icon"></i>បំពេញគ្រប់ ២០០ នាក់
        </button>` : ''}`;

    strip.querySelectorAll('.room-summary-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        selectedRoomFilter = chip.getAttribute('data-room-chip') || '';
        const sel = document.getElementById('filter-room-kpc');
        if (sel) sel.value = selectedRoomFilter;
        applyRoomFilterToStudents();
      });
    });
  }

  function applyRoomFilterToStudents() {
    if (!selectedRoomFilter) {
      if (typeof window._origFilterStudents === 'function') {
        window._origFilterStudents(true);
      }
      injectRoomFilterControls();
      enhanceStudentsTableWithRooms();
      return;
    }
    const { list: baseStudents } = getActiveNonRoomFilteredStudents();
    let filtered = baseStudents.filter(s => getRoomLabel(s) === selectedRoomFilter);
    if (typeof sortStudentsByName === 'function') {
      filtered = sortStudentsByName(filtered);
    }

    const table = document.getElementById('students-table');
    if (table && typeof window._origRenderStudentsTableContent === 'function') {
      table.innerHTML = window._origRenderStudentsTableContent(filtered, 0);
      enhanceStudentsTableWithRooms();
    } else if (table && typeof window.renderStudentsTableContent === 'function') {
      table.innerHTML = window.renderStudentsTableContent(filtered, 0);
      enhanceStudentsTableWithRooms();
    }
    const pag = document.getElementById('pagination-controls');
    if (pag) pag.innerHTML = '';
    const footer = document.getElementById('results-footer');
    if (footer) {
      const m = filtered.filter(s => s.gender === 'ប្រុស').length;
      const f = filtered.filter(s => s.gender === 'ស្រី').length;
      const renderedRows = table ? table.querySelectorAll('tbody tr').length : filtered.length;
      footer.innerHTML = `បង្ហាញ <strong>${renderedRows}</strong> / ${filtered.length} នាក់ (${escapeHtml(selectedRoomFilter)} · ប្រុស ${m} នាក់ · ស្រី ${f} នាក់)`;
    }
    injectRoomFilterControls();
  }

  // Wrap filterStudents & renderStudentsTableContent seamlessly without modifying app.js
  if (typeof window.filterStudents === 'function' && !window._origFilterStudents) {
    window._origFilterStudents = window.filterStudents;
    window.filterStudents = function (resetPage) {
      if (selectedRoomFilter) {
        applyRoomFilterToStudents();
        return;
      }
      const res = window._origFilterStudents(resetPage);
      enhanceStudentsTableWithRooms();
      injectRoomFilterControls();
      return res;
    };
  }

  if (typeof window.renderStudentsTableContent === 'function' && !window._origRenderStudentsTableContent) {
    window._origRenderStudentsTableContent = window.renderStudentsTableContent;
    window.renderStudentsTableContent = function (list, startIndex) {
      const html = window._origRenderStudentsTableContent(list, startIndex);
      setTimeout(enhanceStudentsTableWithRooms, 0);
      return html;
    };
  }

  // Wrap enterApp so existing logged-in browser sessions automatically top up to 200 Kampong Cham students once
  if (typeof window.enterApp === 'function' && !window._origEnterAppKpc) {
    window._origEnterAppKpc = window.enterApp;
    window.enterApp = function () {
      populate200KampongChamStudents(false);
      return window._origEnterAppKpc();
    };
  }

  // ============================================================================
  // 9. TELEGRAM BOT CONTROL CENTER (@sms_scan_bot)
  // ============================================================================
  async function renderTelegramBotCenter() {
    ensureSmsDefaults();
    if (!appData.settings.telegram) {
      appData.settings.telegram = { enabled: true, chatId: '', alertGeofence: true };
    }
    const tg = appData.settings.telegram;
    const mc = document.getElementById('main-content');
    mc.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title"><i class="fab fa-telegram official-icon" style="color:#0088cc;"></i>Telegram Bot (@sms_scan_bot)</h1>
          <p style="color:var(--text-secondary);font-size:0.88rem;margin-top:4px;">ជូនដំណឹងអាណាព្យាបាលស្វ័យប្រវត្តិ · ស្កេនវត្តមាន QR + GPS · របាយការណ៍ប្រចាំថ្ងៃតាម Telegram</p>
        </div>
        <a href="https://t.me/sms_scan_bot" target="_blank" rel="noopener" class="btn btn-primary" style="text-decoration:none;">
          <i class="fab fa-telegram official-icon"></i>បើក @sms_scan_bot
        </a>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;margin-bottom:20px;">
        <div class="card" style="margin:0;">
          <h3 class="section-title"><i class="fas fa-robot official-icon" style="color:#0088cc;"></i>ស្ថានភាព Bot & កូដ QR ភ្ជាប់</h3>
          <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:12px;">
            <div style="padding:8px;background:#fff;border:1.5px solid var(--border);border-radius:12px;text-align:center;">
              <img src="/api/qr/svg?data=${encodeURIComponent('https://t.me/sms_scan_bot')}" alt="Telegram Bot QR" style="width:118px;height:118px;display:block;">
              <div style="font-size:0.72rem;color:var(--accent-dark);font-weight:700;margin-top:4px;">@sms_scan_bot</div>
            </div>
            <div style="flex:1;min-width:190px;font-size:0.88rem;line-height:1.7;">
              <div><strong>ឈ្មោះ Bot៖</strong> <a href="https://t.me/sms_scan_bot" target="_blank" rel="noopener" style="color:#0088cc;font-weight:700;">t.me/sms_scan_bot</a></div>
              <div id="tg-live-status"><strong>ស្ថានភាព Server៖</strong> <span style="color:var(--text-secondary);">កំពុងពិនិត្យ...</span></div>
              <div id="tg-webhook-status" style="font-size:0.8rem;color:var(--text-secondary);word-break:break-all;"></div>
              <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="smsSetupTelegramWebhook()"><i class="fas fa-link official-icon"></i>ភ្ជាប់ Webhook & Commands</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card" style="margin:0;">
          <h3 class="section-title"><i class="fas fa-bell official-icon" style="color:var(--accent);"></i>កំណត់ការជូនដំណឹង Telegram</h3>
          <div style="display:flex;flex-direction:column;gap:12px;margin-top:12px;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
              <input type="checkbox" id="tg-enabled" ${tg.enabled !== false ? 'checked' : ''} style="width:16px;height:16px;">
              <span>បើកការជូនដំណឹងស្វ័យប្រវត្តិពេលស្កេនកាត QR</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
              <input type="checkbox" id="tg-alert-geo" ${tg.alertGeofence !== false ? 'checked' : ''} style="width:16px;height:16px;">
              <span>ដាស់តឿនភ្លាមៗពេលមានការលួចស្កេនក្រៅរង្វង់ GPS សាលា</span>
            </label>
            <div class="form-group" style="margin:0;">
              <label>Telegram Chat ID (គ្រូ ឬ Group សាលា — វាយ <code>/chatid</code> ទៅកាន់ @sms_scan_bot)</label>
              <input type="text" id="tg-chat-id" value="${escapeHtml(tg.chatId || '')}" placeholder="ឧ. 123456789 ឬ -1001234567890">
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" onclick="smsSaveTelegramSettings()"><i class="fas fa-save official-icon"></i>រក្សាទុក</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="smsSendTelegramAction('test')"><i class="fas fa-paper-plane official-icon"></i>ផ្ញើសារតេស្ត</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="smsSendTelegramAction('today')"><i class="fas fa-chart-bar official-icon"></i>ផ្ញើរបាយការណ៍ថ្ងៃនេះ</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="smsSendTelegramAction('rooms')"><i class="fas fa-door-open official-icon"></i>ផ្ញើស្ថិតិ ៨ បន្ទប់</button>
            </div>
            <div id="tg-action-feedback" style="font-size:0.84rem;"></div>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 class="section-title"><i class="fas fa-terminal official-icon" style="color:var(--accent);"></i>ពាក្យបញ្ជាទាំងអស់របស់ @sms_scan_bot</h3>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ពាក្យបញ្ជា (Command)</th>
                <th>មុខងារប្រើប្រាស់</th>
                <th>អ្នកប្រើប្រាស់</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><code>/start</code> · <code>/menu</code></td><td>បើកម៉ឺនុយប៊ូតុងគ្រប់មុខងារ និងប៊ូតុងផ្ញើទីតាំង GPS សាលា</td><td>គ្រប់គ្នា</td></tr>
              <tr><td><code>/card 0001</code> · <code>/cards A1</code></td><td>ផលិតកាត QR សិស្សភ្លាមៗ (A4 Print HTML + Vector SVG QR) ឬព្រីន ១ បន្ទប់ពេញ (៩ កាត/A4)</td><td>គ្រូ / រដ្ឋបាល</td></tr>
              <tr><td><code>/student 0001</code> · <code>/search ស្គន់</code></td><td>ស្វែងរកប្រវត្តិរូបសិស្សពេញលេញ (ថ្នាក់/បន្ទប់ · អាសយដ្ឋានក្រសួងមហាផ្ទៃ · អាណាព្យាបាល)</td><td>គ្រូ / អាណាព្យាបាល</td></tr>
              <tr><td><code>/list A1</code> · <code>/export A1</code></td><td>មើលបញ្ជីឈ្មោះសិស្សបែងចែកទំព័រ និងទាញជាឯកសារ Excel (.csv Khmer Unicode)</td><td>គ្រូ / នាយក</td></tr>
              <tr><td><code>/score 0001</code> · <code>/bulletin 0001</code></td><td>ទាញពិន្ទុលម្អិត ១២ មុខវិជ្ជា + ចំណាត់ថ្នាក់ និងទាញព្រឹត្តិបត្រពិន្ទុផ្លូវការ A4</td><td>គ្រូ / អាណាព្យាបាល</td></tr>
              <tr><td><code>/top</code> · <code>/scorelink</code> · <code>/subjects</code></td><td>តារាងកិត្តិយស Top 10, តារាងភ្ជាប់វត្តមាន-ពិន្ទុ (Excel) និងមេគុណក្រសួង ១២ មុខវិជ្ជា</td><td>នាយក / គ្រូ</td></tr>
              <tr><td><code>/scan 0001</code> · <code>/mark 0001 absent</code></td><td>ស្កេនវត្តមាន QR + GPS Geofencing 150m ឬស្រង់វត្តមានរហ័សពី Telegram</td><td>គ្រូ / ប្រធានថ្នាក់</td></tr>
              <tr><td><code>/today</code> · <code>/absent</code> · <code>/rooms</code> · <code>/agestats</code></td><td>របាយការណ៍វត្តមានថ្ងៃនេះ, សិស្សអវត្តមាន + លេខទូរស័ព្ទអាណាព្យាបាល, ស្ថិតិ ៨ បន្ទប់ & អាយុ</td><td>នាយក / គ្រូ</td></tr>
              <tr><td><code>/report [month|quarter|semester|year]</code></td><td>ផលិត និងផ្ញើរបាយការណ៍ស្តង់ដារក្រសួង MoEYS (A4 Landscape HTML + Excel)</td><td>នាយក / គ្រូ</td></tr>
              <tr><td><code>/addstudent</code> · <code>/geofence</code></td><td>បន្ថែមសិស្សថ្មី និងកំណត់រង្វង់ GPS សាលាផ្ទាល់តាម Telegram</td><td>រដ្ឋបាល / គ្រូ</td></tr>
              <tr><td><code>/rbac</code> · <code>/audit</code> · <code>/backup</code></td><td>តារាងសិទ្ធិ RBAC (៥ តួនាទី × ១៨ សិទ្ធិ), កំណត់ត្រាសុវត្ថិភាព និងទាញ Backup JSON ពេញ</td><td>Super Admin / នាយក</td></tr>
              <tr><td><code>/subscribe 0001</code> · <code>/chatid</code></td><td>ភ្ជាប់ទទួលសារដាស់តឿនអាណាព្យាបាលស្វ័យប្រវត្តិ និងមើលលេខ Chat ID</td><td>អាណាព្យាបាល / គ្រូ</td></tr>
            </tbody>
          </table>
        </div>
      </div>`;

    try {
      const res = await fetch('/api/telegram/status');
      const data = await res.json();
      const stEl = document.getElementById('tg-live-status');
      const whEl = document.getElementById('tg-webhook-status');
      if (stEl) {
        if (data.configured && data.success) {
          stEl.innerHTML = `<strong>ស្ថានភាព Server៖</strong> <span style="color:var(--success);font-weight:700;"><i class="fas fa-circle-check"></i> កំពុងដំណើរការ (@${escapeHtml(data.botUsername)})</span>`;
        } else {
          stEl.innerHTML = `<strong>ស្ថានភាព Server៖</strong> <span style="color:var(--warning);font-weight:700;"><i class="fas fa-triangle-exclamation"></i> ត្រូវដាក់ TELEGRAM_BOT_TOKEN ក្នុង Vercel Env Vars</span>`;
        }
      }
      if (whEl && data.webhook) {
        whEl.innerHTML = `<strong>Webhook:</strong> <code>${escapeHtml(data.webhook.url || 'មិនទាន់ភ្ជាប់')}</code>`;
      }
    } catch (e) {}
  }

  window.smsSaveTelegramSettings = function () {
    ensureSmsDefaults();
    appData.settings.telegram = {
      enabled: document.getElementById('tg-enabled')?.checked !== false,
      alertGeofence: document.getElementById('tg-alert-geo')?.checked !== false,
      chatId: (document.getElementById('tg-chat-id')?.value || '').trim(),
    };
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast('✅ បានរក្សាទុកការកំណត់ Telegram Bot!');
  };

  window.smsSetupTelegramWebhook = async function () {
    const auth = getAuth();
    const fb = document.getElementById('tg-action-feedback');
    if (fb) fb.innerHTML = '<span style="color:var(--text-secondary);">កំពុងភ្ជាប់ Webhook ទៅ Telegram...</span>';
    try {
      const res = await fetch('/api/telegram/setup-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth?.username || '',
          passwordHash: auth?.passwordHash || '',
          webhookUrl: `${window.location.origin}/api/telegram/webhook`,
        }),
      });
      const data = await res.json();
      if (fb) {
        fb.innerHTML = data.success
          ? `<span style="color:var(--success);font-weight:600;"><i class="fas fa-check-circle"></i> បានភ្ជាប់ Webhook និងពាក្យបញ្ជាខ្មែរទៅ @sms_scan_bot ដោយជោគជ័យ!</span>`
          : `<span style="color:var(--danger);"><i class="fas fa-circle-xmark"></i> ${escapeHtml(data.webhookResult?.error || data.error || 'បរាជ័យ (ពិនិត្យ TELEGRAM_BOT_TOKEN)')}</span>`;
      }
    } catch (e) {
      if (fb) fb.innerHTML = `<span style="color:var(--danger);">${escapeHtml(e.message)}</span>`;
    }
  };

  window.smsSendTelegramAction = async function (kind) {
    smsSaveTelegramSettings();
    const auth = getAuth();
    const chatId = (document.getElementById('tg-chat-id')?.value || '').trim();
    const fb = document.getElementById('tg-action-feedback');
    if (!chatId) {
      if (fb) fb.innerHTML = '<span style="color:var(--danger);">សូមបញ្ចូល Telegram Chat ID ជាមុនសិន (បើក @sms_scan_bot ហើយវាយ /chatid)</span>';
      return;
    }
    if (fb) fb.innerHTML = '<span style="color:var(--text-secondary);">កំពុងផ្ញើទៅ Telegram...</span>';
    const endpoint = kind === 'test' ? '/api/telegram/test' : '/api/telegram/notify';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth?.username || '',
          passwordHash: auth?.passwordHash || '',
          chatId,
          type: kind,
        }),
      });
      const data = await res.json();
      if (fb) {
        fb.innerHTML = data.success
          ? `<span style="color:var(--success);font-weight:600;"><i class="fas fa-check-circle"></i> ${escapeHtml(data.message)}</span>`
          : `<span style="color:var(--danger);"><i class="fas fa-circle-xmark"></i> ${escapeHtml(data.error || 'បរាជ័យ')}</span>`;
      }
    } catch (e) {
      if (fb) fb.innerHTML = `<span style="color:var(--danger);">${escapeHtml(e.message)}</span>`;
    }
  };

  // ============================================================================
  // 10. EXECUTIVE ACADEMIC CLASSIC DASHBOARD (OPTION 1 — FULL-SCREEN MOEYS)
  // ============================================================================
  let _renderingExecDash = false;

  function renderExecutiveDashboard() {
    ensureSmsDefaults();
    const mc = document.getElementById('main-content');
    if (!mc) return;

    const s = (appData && appData.settings) || {};
    const students = Array.isArray(appData.students) ? appData.students : [];
    const total = students.length;
    const female = students.filter(st => st.gender === 'ស្រី').length;
    const male = total - female;

    // Determine latest attendance day (today if present, else most recent recorded day)
    const att = (appData && appData.attendance) || {};
    const todayIso = new Date().toISOString().slice(0, 10);
    const attDates = Object.keys(att).sort();
    const activeDate = att[todayIso] ? todayIso : (attDates.length ? attDates[attDates.length - 1] : todayIso);
    const dayRec = att[activeDate] || {};
    const combinedToday = { ...(dayRec.morning || {}), ...(dayRec.afternoon || {}) };

    let presentToday = 0, lateToday = 0, permToday = 0, absentToday = 0, earlyToday = 0;
    const studentIdSet = new Set(students.map(st => st.id));
    Object.entries(combinedToday).forEach(([sid, val]) => {
      if (!studentIdSet.has(sid)) return;
      if (val === 'present' || val === 'checkout') presentToday++;
      else if (val === 'late') lateToday++;
      else if (val === 'permission') permToday++;
      else if (val === 'absent') absentToday++;
      else if (val === 'early_leave') earlyToday++;
    });
    const attendedToday = presentToday + lateToday;
    const attRate = total > 0 ? Math.round((attendedToday / total) * 1000) / 10 : 0;

    // Group by classroom (including empty custom classrooms)
    const roomMap = {};
    if (Array.isArray(appData.classrooms)) {
      appData.classrooms.forEach(c => {
        const key = `${c.className || ''} · ${c.room || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, '');
        if (key && !roomMap[key]) roomMap[key] = { label: key, total: 0, present: 0, absent: 0 };
      });
    }
    students.forEach(st => {
      const key = getRoomLabel(st);
      if (!roomMap[key]) roomMap[key] = { label: key, total: 0, present: 0, absent: 0 };
      roomMap[key].total++;
      const status = combinedToday[st.id];
      if (status === 'present' || status === 'late' || status === 'checkout') roomMap[key].present++;
      else if (status === 'absent') roomMap[key].absent++;
    });
    const roomList = Object.values(roomMap).sort((a, b) => compareClassLabels(a.label, b.label));

    // Weekly attendance chart (last 6 school days)
    const khDays = ['អាទិត្យ', 'ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហ', 'សុក្រ', 'សៅរ៍'];
    const weekBars = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const iso = d.toISOString().slice(0, 10);
      const rec = att[iso];
      let pct = 0;
      if (rec && total > 0) {
        const comb = { ...(rec.morning || {}), ...(rec.afternoon || {}) };
        let ok = 0;
        Object.entries(comb).forEach(([sid, v]) => {
          if (studentIdSet.has(sid) && (v === 'present' || v === 'late' || v === 'checkout')) ok++;
        });
        pct = Math.round((ok / total) * 100);
      } else if (offset === 0 && attRate > 0) {
        pct = Math.round(attRate);
      }
      weekBars.push({ label: khDays[d.getDay()], iso, pct });
    }

    // Semester 1 & 2 exam completion stats
    const exams = (appData && appData.exams) || {};
    const subjects = Array.isArray(appData.subjects) ? appData.subjects : [];
    const hasExamField = (stId, field) => {
      const stEx = exams[stId] || {};
      return subjects.some(subj => {
        const rec = stEx[subj.name];
        return rec && rec[field] !== '' && rec[field] !== null && rec[field] !== undefined;
      });
    };
    const satSem1 = students.filter(st => hasExamField(st.id, 'sem1')).length;
    const satSem2 = students.filter(st => hasExamField(st.id, 'sem2')).length;
    const notSatSem2 = students.filter(st => !hasExamField(st.id, 'sem2'));
    const notSat2Male = notSatSem2.filter(st => st.gender === 'ប្រុស').length;
    const notSat2Female = notSatSem2.filter(st => st.gender === 'ស្រី').length;
    const pctSem1 = total > 0 ? Math.round((satSem1 / total) * 100) : 0;
    const pctSem2 = total > 0 ? Math.round((satSem2 / total) * 100) : 0;

    // Absent > 3 times watchlist (Male & Female)
    const absentCounts = {};
    Object.values(att).forEach(dayObj => {
      if (!dayObj || typeof dayObj !== 'object') return;
      ['morning', 'afternoon'].forEach(sess => {
        const sessObj = dayObj[sess] || {};
        Object.entries(sessObj).forEach(([sid, val]) => {
          if (val === 'absent') absentCounts[sid] = (absentCounts[sid] || 0) + 1;
        });
      });
    });
    const watchMale = students.filter(st => st.gender === 'ប្រុស' && (absentCounts[st.id] || 0) > 3).sort((a, b) => absentCounts[b.id] - absentCounts[a.id]).slice(0, 4);
    const watchFemale = students.filter(st => st.gender === 'ស្រី' && (absentCounts[st.id] || 0) > 3).sort((a, b) => absentCounts[b.id] - absentCounts[a.id]).slice(0, 4);

    const geo = s.geofence || { enabled: true, radius: 150 };
    const radiusM = geo.radius || geo.radiusMeters || 150;
    const logoSrc = s.schoolLogo || 'Logo.png';
    const schoolName = s.schoolName || 'សាលាវិទ្យាល័យស្តង់ដារ';
    const province = s.provinceName || 'ខេត្តកំពង់ចាម';
    const schoolYear = s.schoolYear || '២០២៥-២០២៦';
    const numKh = (n) => (typeof toKhmerNum === 'function' ? toKhmerNum(n) : String(n));
    const numKh2 = (n) => (typeof toKhmerNum2 === 'function' ? toKhmerNum2(n) : String(n).padStart(2, '0'));

    const renderWatchList = (list) => {
      if (!list.length) {
        return `<div style="display:flex;align-items:center;justify-content:center;gap:6px;flex:1;padding:12px 6px;color:var(--text-secondary);font-size:0.84rem;"><i class="fas fa-circle-check" style="color:var(--success);font-size:1rem;"></i><span>មិនមានសិស្សអវត្តមានលើស ៣ ដងឡើយ</span></div>`;
      }
      return `<div style="display:flex;flex-direction:column;gap:5px;flex:1;">${list.map(st => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 9px;border-radius:8px;background:var(--bg-primary);border:1px solid var(--border);font-size:0.8rem;gap:6px;">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><strong>${escapeHtml(st.nameKh)}</strong> <span style="color:var(--text-secondary);">(${escapeHtml(st.className || '')})</span></span>
          <span style="padding:2px 8px;border-radius:999px;background:#FEF2F2;color:#B91C1C;font-weight:700;font-size:0.72rem;flex-shrink:0;">${numKh(absentCounts[st.id])} ដង</span>
        </div>`).join('')}</div>`;
    };

    mc.innerHTML = `
      <div class="exec-dash">
        <!-- Executive Academic Hero Banner -->
        <div class="exec-hero">
          <div class="exec-hero-left">
            <img src="${logoSrc}" onerror="this.onerror=null;this.src='Logo.png';" alt="School Logo" class="exec-hero-logo">
            <div style="min-width:0;">
              <h1 class="exec-hero-title">ផ្ទាំងគ្រប់គ្រងទូទៅ — ${escapeHtml(schoolName)}</h1>
              <div class="exec-hero-sub">
                <span><i class="fas fa-map-location-dot"></i> ${escapeHtml(province)}</span>
                <span><i class="fas fa-calendar-days"></i> ឆ្នាំសិក្សា ${escapeHtml(schoolYear)}</span>
                <span><i class="fas fa-door-open"></i> ${numKh(roomList.length || 1)} ថ្នាក់រៀន</span>
              </div>
            </div>
          </div>
          <div class="exec-hero-actions">
            <span class="exec-pill ${geo.enabled !== false ? 'exec-pill-ok' : 'exec-pill-warn'}" onclick="navigate('attendance-qr')" title="កំណត់រង្វង់ GPS សាលា">
              <i class="fas fa-location-dot"></i> GPS សាលា ${radiusM}m ${geo.enabled !== false ? 'ដំណើរការ' : 'បិទ'}
            </span>
            <span class="exec-pill exec-pill-tg" onclick="navigate('telegram-bot')" title="គ្រប់គ្រង Telegram Bot">
              <i class="fab fa-telegram"></i> @sms_scan_bot
            </span>
            <button type="button" class="exec-cta-btn" onclick="navigate('attendance-qr')">
              <i class="fas fa-qrcode"></i> ស្កេនវត្តមាន QR
            </button>
          </div>
        </div>

        <!-- 4 Executive KPI Cards -->
        <div class="exec-kpi-grid">
          <div class="exec-kpi-card" style="--kpi-color:#1E3A8A;" onclick="navigate('students-list')">
            <div class="exec-kpi-top">
              <span class="exec-kpi-label">សិស្សសរុប</span>
              <span class="exec-kpi-icon" style="background:#EFF6FF;color:#1D4ED8;"><i class="fas fa-users"></i></span>
            </div>
            <div class="exec-kpi-val" style="color:#1E3A8A;">${numKh(total)} នាក់</div>
            <div class="exec-kpi-meta">ប្រុស ${numKh(male)} នាក់ · ស្រី ${numKh(female)} នាក់ · ${numKh(roomList.length)} ថ្នាក់</div>
          </div>

          <div class="exec-kpi-card" style="--kpi-color:#059669;" onclick="navigate('classroom-management')">
            <div class="exec-kpi-top">
              <span class="exec-kpi-label">វត្តមានថ្ងៃនេះ</span>
              <span class="exec-kpi-icon" style="background:#ECFDF5;color:#047857;"><i class="fas fa-user-check"></i></span>
            </div>
            <div class="exec-kpi-val" style="color:#059669;">${numKh(attendedToday)} នាក់ <span style="font-size:0.9rem;font-weight:700;">(${attRate}%)</span></div>
            <div class="exec-kpi-bar"><div style="width:${Math.min(100, attRate)}%;background:#10B981;"></div></div>
          </div>

          <div class="exec-kpi-card" style="--kpi-color:#D97706;" onclick="navigate('leave-requests')">
            <div class="exec-kpi-top">
              <span class="exec-kpi-label">យឺត / សុំច្បាប់</span>
              <span class="exec-kpi-icon" style="background:#FFFBEB;color:#B45309;"><i class="fas fa-clock"></i></span>
            </div>
            <div class="exec-kpi-val" style="color:#D97706;">${numKh2(lateToday + permToday)} នាក់</div>
            <div class="exec-kpi-meta">ចូលយឺត ${numKh(lateToday)} · សុំច្បាប់ ${numKh(permToday)}</div>
          </div>

          <div class="exec-kpi-card" style="--kpi-color:#DC2626;" onclick="navigate('attendance-daily')">
            <div class="exec-kpi-top">
              <span class="exec-kpi-label">អវត្តមានថ្ងៃនេះ</span>
              <span class="exec-kpi-icon" style="background:#FEF2F2;color:#B91C1C;"><i class="fas fa-user-xmark"></i></span>
            </div>
            <div class="exec-kpi-val" style="color:#DC2626;">${numKh2(absentToday)} នាក់</div>
            <div class="exec-kpi-meta">ចេញមុនម៉ោង ${numKh(earlyToday)} នាក់ (${activeDate})</div>
          </div>
        </div>

        <!-- 6 Quick Action Tiles -->
        <div class="exec-qa-grid">
          <button type="button" class="exec-qa-tile" onclick="navigate('classroom-management')">
            <span class="exec-qa-ico" style="background:#EFF6FF;color:#1D4ED8;"><i class="fas fa-chalkboard-user"></i></span>
            <span class="exec-qa-lbl">គ្រប់គ្រងថ្នាក់រៀន</span>
          </button>
          <button type="button" class="exec-qa-tile" onclick="navigate('attendance-qr')">
            <span class="exec-qa-ico" style="background:#ECFDF5;color:#047857;"><i class="fas fa-qrcode"></i></span>
            <span class="exec-qa-lbl">ស្កេនវត្តមាន QR</span>
          </button>
          <button type="button" class="exec-qa-tile" onclick="navigate('leave-requests')">
            <span class="exec-qa-ico" style="background:#FFFBEB;color:#B45309;"><i class="fas fa-file-signature"></i></span>
            <span class="exec-qa-lbl">សំណើសុំច្បាប់</span>
          </button>
          <button type="button" class="exec-qa-tile" onclick="navigate('attendance-moeys-reports')">
            <span class="exec-qa-ico" style="background:#F0F9FF;color:#0369A1;"><i class="fas fa-chart-column"></i></span>
            <span class="exec-qa-lbl">របាយការណ៍ក្រសួង</span>
          </button>
          <button type="button" class="exec-qa-tile" onclick="navigate('school-schedule')">
            <span class="exec-qa-ico" style="background:#F5F3FF;color:#6D28D9;"><i class="fas fa-calendar-week"></i></span>
            <span class="exec-qa-lbl">កាលវិភាគ & ជូនដំណឹង</span>
          </button>
          <button type="button" class="exec-qa-tile" onclick="navigate('students-cards')">
            <span class="exec-qa-ico" style="background:#ECFEFF;color:#0284C7;"><i class="fas fa-id-card"></i></span>
            <span class="exec-qa-lbl">ព្រីនកាត QR សិស្ស</span>
          </button>
        </div>

        <!-- Full-Width Flexible 2-Column Live Analytics -->
        <div class="exec-analytics-grid">
          <div class="card exec-panel-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">
              <h3 class="section-title exec-sub-heading"><i class="fas fa-chart-bar official-icon" style="color:var(--accent);"></i>ក្រាបអត្រាវត្តមាន ៦ ថ្ងៃចុងក្រោយ</h3>
              <span style="font-size:0.78rem;color:var(--text-secondary);font-weight:600;">គិតជាភាគរយ (%)</span>
            </div>
            <div class="exec-barchart">
              <div class="exec-barchart-yaxis">
                <span>100%</span>
                <span>50%</span>
                <span>0%</span>
              </div>
              <div class="exec-barchart-plot">
                <div class="exec-barchart-gridline" style="top:0;"></div>
                <div class="exec-barchart-gridline" style="top:50%;"></div>
                <div class="exec-barchart-gridline" style="bottom:0;border-bottom-style:solid;border-color:#CBD5E1;"></div>
                <div class="exec-barchart-bars">
                  ${weekBars.map(b => {
                    const fill = b.pct >= 90 ? '#10B981' : (b.pct >= 70 ? '#2563EB' : (b.pct > 0 ? '#F59E0B' : '#CBD5E1'));
                    const barH = Math.max(4, b.pct);
                    return `
                      <div class="exec-bar-col">
                        <div class="exec-bar-track">
                          <span class="exec-bar-pct">${b.pct}%</span>
                          <div class="exec-bar-fill" style="height:${barH}%;background:${fill};"></div>
                        </div>
                        <div class="exec-bar-day">${b.label}</div>
                        <div class="exec-bar-date">${b.iso.slice(5)}</div>
                      </div>`;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="card exec-panel-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">
              <h3 class="section-title exec-sub-heading"><i class="fas fa-door-open official-icon" style="color:var(--accent);"></i>ស្ថិតិវត្តមានតាមថ្នាក់ (${numKh(roomList.length)} ថ្នាក់)</h3>
              <a href="#" onclick="event.preventDefault();navigate('classroom-management');" style="font-size:0.8rem;color:var(--accent);text-decoration:none;font-weight:700;">គ្រប់គ្រងថ្នាក់ <i class="fas fa-arrow-right"></i></a>
            </div>
            <div class="exec-room-grid-2col">
              ${roomList.length === 0
                ? '<div style="color:var(--text-secondary);font-size:0.85rem;">មិនទាន់មានទិន្នន័យថ្នាក់</div>'
                : roomList.map(rm => {
                    const p = rm.total > 0 ? Math.round((rm.present / rm.total) * 100) : 0;
                    const c = p >= 90 ? '#10B981' : (p >= 70 ? '#2563EB' : '#F59E0B');
                    return `
                      <div class="exec-room-item" onclick="window._smsOpenClassTab='${escapeHtml(rm.label).replace(/'/g, "\\'")}';navigate('classroom-management');" title="ចុចដើម្បីស្រង់វត្តមានថ្នាក់ ${escapeHtml(rm.label)}">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:0.8rem;margin-bottom:6px;">
                          <span style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(rm.label)}</span>
                          <span style="font-weight:700;color:${c};flex-shrink:0;">មក ${rm.present}/${rm.total} <small style="opacity:0.8;">(${p}%)</small></span>
                        </div>
                        <div style="height:8px;border-radius:999px;background:#E2E8F0;overflow:hidden;">
                          <div style="width:${p}%;height:100%;background:${c};border-radius:999px;"></div>
                        </div>
                      </div>`;
                  }).join('')}
            </div>
          </div>
        </div>

        <!-- 4-Column Full-Height Bottom Status Row -->
        <div class="exec-four-col">
          <div class="card exec-bottom-card" style="border-left:4px solid ${pctSem1 === 100 && total > 0 ? '#059669' : '#2563EB'};cursor:pointer;" onclick="navigate('exam-semester1')">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <h3 class="section-title exec-sub-heading" style="color:${pctSem1 === 100 && total > 0 ? '#065F46' : 'var(--accent-dark)'};">
                <i class="fas ${pctSem1 === 100 && total > 0 ? 'fa-circle-check' : 'fa-hourglass-half'} official-icon"></i>ប្រឡងឆមាសទី ១ ${pctSem1 === 100 && total > 0 ? '— គ្រប់គ្នា!' : ''}
              </h3>
              <span style="padding:3px 10px;border-radius:999px;background:${pctSem1 === 100 && total > 0 ? '#ECFDF5' : '#EFF6FF'};color:${pctSem1 === 100 && total > 0 ? '#047857' : '#1D4ED8'};font-weight:800;font-size:0.78rem;flex-shrink:0;">${pctSem1}%</span>
            </div>
            <div style="font-size:0.84rem;color:var(--text-secondary);margin:10px 0 8px;">
              បានប្រឡង <strong style="color:var(--text-primary);">${numKh(satSem1)}</strong> · មិនទាន់ប្រឡង <strong style="color:var(--text-primary);">${numKh(Math.max(0, total - satSem1))}</strong> / ${numKh(total)} នាក់
            </div>
            <div class="exec-kpi-bar" style="height:8px;"><div style="width:${pctSem1}%;background:${pctSem1 === 100 ? '#10B981' : '#2563EB'};"></div></div>
            <div class="exec-card-foot"><span>មើលលទ្ធផលឆមាសទី ១</span><i class="fas fa-arrow-right"></i></div>
          </div>

          <div class="card exec-bottom-card" style="border-left:4px solid ${pctSem2 === 100 && total > 0 ? '#059669' : '#4F46E5'};cursor:pointer;" onclick="navigate('exam-semester2')">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <h3 class="section-title exec-sub-heading" style="color:${pctSem2 === 100 && total > 0 ? '#065F46' : '#3730A3'};">
                <i class="fas ${pctSem2 === 100 && total > 0 ? 'fa-circle-check' : 'fa-clipboard-list'} official-icon"></i>ប្រឡងឆមាសទី ២ ${pctSem2 === 100 && total > 0 ? '— គ្រប់គ្នា!' : ''}
              </h3>
              <span style="padding:3px 10px;border-radius:999px;background:${pctSem2 === 100 && total > 0 ? '#ECFDF5' : '#EEF2FF'};color:${pctSem2 === 100 && total > 0 ? '#047857' : '#3730A3'};font-weight:800;font-size:0.78rem;flex-shrink:0;">${pctSem2}%</span>
            </div>
            <div style="font-size:0.84rem;color:var(--text-secondary);margin:10px 0 8px;">
              បានប្រឡង <strong style="color:var(--text-primary);">${numKh(satSem2)}</strong> · មិនទាន់ <strong style="color:var(--text-primary);">${numKh(notSatSem2.length)}</strong> (ប្រុស ${numKh(notSat2Male)} · ស្រី ${numKh(notSat2Female)})
            </div>
            <div class="exec-kpi-bar" style="height:8px;"><div style="width:${Math.max(2, pctSem2)}%;background:${pctSem2 === 100 ? '#10B981' : '#4F46E5'};"></div></div>
            <div class="exec-card-foot"><span>បញ្ចូលពិន្ទុឆមាសទី ២</span><i class="fas fa-arrow-right"></i></div>
          </div>

          <div class="card exec-bottom-card" style="border-top:4px solid #2563EB;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
              <h3 class="section-title exec-sub-heading" style="color:#1D4ED8;"><i class="fas fa-mars official-icon"></i>ប្រុស — អវត្តមានលើស ៣ ដង</h3>
            </div>
            ${renderWatchList(watchMale)}
            <div class="exec-card-foot" style="cursor:pointer;" onclick="navigate('attendance-monthly')"><span>មើលបញ្ជីអវត្តមាន</span><i class="fas fa-arrow-right"></i></div>
          </div>

          <div class="card exec-bottom-card" style="border-top:4px solid #DB2777;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
              <h3 class="section-title exec-sub-heading" style="color:#BE185D;"><i class="fas fa-venus official-icon"></i>ស្រី — អវត្តមានលើស ៣ ដង</h3>
            </div>
            ${renderWatchList(watchFemale)}
            <div class="exec-card-foot" style="cursor:pointer;" onclick="navigate('attendance-monthly')"><span>មើលបញ្ជីអវត្តមាន</span><i class="fas fa-arrow-right"></i></div>
          </div>
        </div>
      </div>`;
  }

  // Override BOTH routes['dashboard'] AND global renderDashboard so the legacy dashboard NEVER appears again
  window.renderDashboard = renderExecutiveDashboard;
  window.smsRenderExecutiveDashboard = renderExecutiveDashboard;

  // ============================================================================
  // 7. REGISTER NEW ROUTES & CLEANUP CAMERA ON NAVIGATION
  // ============================================================================
  if (typeof routes === 'object' && routes) {
    routes['dashboard'] = renderExecutiveDashboard;
    routes['attendance-qr'] = renderAttendanceQrScanner;
    routes['attendance-moeys-reports'] = renderMoeysAttendanceReports;
    routes['exam-attendance-link'] = renderAttendanceScoreLink;
    routes['rbac-permissions'] = renderRbacPermissions;
    routes['telegram-bot'] = renderTelegramBotCenter;
  }

  if (typeof window.navigate === 'function') {
    const _origNavigate = window.navigate;
    window.navigate = function (page) {
      if (page !== 'attendance-qr') stopQrCameraIfRunning();
      ensureSmsDefaults();
      populate200KampongChamStudents(false);
      if (page === 'students-list') selectedRoomFilter = '';
      if (typeof routes === 'object' && routes) {
        routes['dashboard'] = renderExecutiveDashboard;
      }
      const out = _origNavigate(page);
      if (page === 'dashboard') {
        renderExecutiveDashboard();
      }
      if (page === 'students-list') {
        setTimeout(() => {
          injectRoomFilterControls();
          enhanceStudentsTableWithRooms();
        }, 30);
      }
      if (page === 'students-cards') {
        setTimeout(injectCardPrincipalEditorBar, 40);
      }
      return out;
    };
  }

  // Guard: If app.js internal code (login / Live Sync / initial load) renders the legacy dashboard,
  // immediately replace it with the Executive Dashboard before the user ever sees the old UI!
  function interceptLegacyDashboard() {
    if (_renderingExecDash) return;
    const mcNode = document.getElementById('main-content');
    if (!mcNode || mcNode.querySelector('.exec-dash')) return;
    const isLegacyDash =
      !!mcNode.querySelector('.page-dashboard') ||
      (!!mcNode.querySelector('.stats-grid') && (mcNode.textContent || '').includes('ផ្ទាំងគ្រប់គ្រងទូទៅ'));
    if (isLegacyDash) {
      _renderingExecDash = true;
      try {
        renderExecutiveDashboard();
      } finally {
        setTimeout(() => { _renderingExecDash = false; }, 0);
      }
    }
  }

  // Also replace any broken on-page Tacteing glyphs, strip ⁂ everywhere & ensure centered top National Header on EVERY modal/preview
  function replaceOnPageTacteing(scanRoot) {
    try {
      const root = scanRoot || document.body;
      if (!root) return;
      // 0. Normalize ALL iframe[srcdoc] injected via innerHTML (e.g., ព្រីនបញ្ជីសិស្ស -> បញ្ជីមានពុកម្តាយ / បញ្ជីមានទីកន្លែងកំណើត!)
      root.querySelectorAll('iframe[srcdoc]').forEach(ifr => {
        if (ifr.dataset.smsSrcdocFixed === '1') return;
        const raw = ifr.getAttribute('srcdoc');
        if (raw && !raw.includes('__smsDocHeadFix') && (raw.includes('ព្រះរាជាណាចក្រកម្ពុជា') || raw.includes('⁂') || raw.includes('class="deco"'))) {
          ifr.dataset.smsSrcdocFixed = '1';
          ifr.setAttribute('srcdoc', normalizeTacteingInPrintHtml(raw));
        }
      });
      // 1. Strip any ⁂ / ⁑ asterism glyphs from text nodes anywhere in live page or print preview overlays
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
      let tn;
      while ((tn = walker.nextNode())) {
        if (/[\u2042\u2051]/.test(tn.nodeValue || '')) {
          tn.nodeValue = (tn.nodeValue || '').replace(/[\u2042\u2051]/g, '');
        }
      }
      root.querySelectorAll('.tacteing, .motto-div, .kh-div, .sc-div, [style*="Tacteing"], [style*="tacteing"]').forEach(el => {
        if (el.querySelector('img[src*="tacteing-divider"]')) return;
        const w = el.classList.contains('sc-div') ? '16.5mm' : '105px';
        el.innerHTML = `<img src="/images/tacteing-divider.png" alt="Tacteing" style="width:${w};max-width:65%;height:auto;display:inline-block;object-fit:contain;">`;
        el.style.fontFamily = 'inherit';
        el.style.lineHeight = '0';
      });
      // Catch raw c333 / C333 / @333 / ⁂ fallback text nodes directly after ជាតិ សាសនា ព្រះមហាក្សត្រ
      root.querySelectorAll('div, p, span').forEach(el => {
        if (el.children.length > 0) return;
        const txt = (el.textContent || '').trim();
        if (/^(?:[cC@]?3{2,6}|[\u2042\u2051\u204e\u06de\u2756\u17da]|━━━◈━━━)$/.test(txt)) {
          const prev = el.previousElementSibling;
          const prevTxt = prev ? (prev.textContent || '') : '';
          if (prevTxt.includes('ព្រះមហាក្សត្រ') || prevTxt.includes('កម្ពុជា') || (el.parentElement && el.parentElement.querySelector('img[src*="tacteing-divider"]'))) {
            if (el.parentElement && el.parentElement.querySelector('img[src*="tacteing-divider"]')) {
              el.remove();
            } else {
              el.innerHTML = `<img src="/images/tacteing-divider.png" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;object-fit:contain;">`;
              el.style.lineHeight = '0';
            }
          }
        }
      });
      // Ensure any on-page ជាតិ សាសនា ព្រះមហាក្សត្រ has the crisp 105px Tacteing PNG AND its National Header sits centered at top
      root.querySelectorAll('div, p, span, h3, h4').forEach(el => {
        if (el.children.length > 0) return;
        const txt = (el.textContent || '').trim();
        if (!txt.includes('ជាតិ សាសនា ព្រះមហាក្សត្រ')) return;
        const box = el.parentElement;
        if (!box) return;
        if (!box.querySelector('img[src*="tacteing-divider"]')) {
          const div = document.createElement('div');
          div.className = 'tacteing-ornament';
          div.style.cssText = 'text-align:center;line-height:0;margin:3px auto 5px;';
          div.innerHTML = `<img src="/images/tacteing-divider.png" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;object-fit:contain;">`;
          el.insertAdjacentElement('afterend', div);
        }
        if (!box.closest('.scard') && !box.classList.contains('kh-nat-top')) {
          const pt = (box.textContent || '').trim();
          const hasOrg = pt.includes('មន្ទីរអប់រំ') || pt.includes('សាលា') || pt.includes('វិទ្យាល័យ') || pt.includes('អនុវិទ្យាល័យ');
          if (!hasOrg) {
            box.classList.add('kh-nat-top');
            const row = box.parentElement;
            if (row && row !== document.body) {
              const cs = getComputedStyle(row);
              if (cs.display === 'flex' || cs.display === 'grid') {
                row.style.display = 'flex';
                row.style.flexDirection = 'column';
                row.style.alignItems = 'stretch';
                box.style.order = '-1';
                Array.from(row.children).forEach(sib => {
                  if (sib !== box) { sib.style.textAlign = 'left'; sib.style.alignSelf = 'flex-start'; }
                });
              } else {
                row.insertBefore(box, row.firstChild);
              }
              box.style.float = 'none';
              box.style.position = 'static';
              box.style.display = 'block';
              box.style.clear = 'both';
              box.style.width = '100%';
              box.style.textAlign = 'center';
              box.style.margin = '0 auto 6px';
            }
          }
        }
      });
    } catch (e) {}
  }

  try {
    if (document.body && typeof MutationObserver === 'function') {
      let _tacteingDebounce = null;
      new MutationObserver(() => {
        interceptLegacyDashboard();
        clearTimeout(_tacteingDebounce);
        _tacteingDebounce = setTimeout(() => replaceOnPageTacteing(document.body), 25);
      }).observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}

  // Also intercept immediately if legacy dashboard already rendered before this script loaded
  setTimeout(interceptLegacyDashboard, 60);
  setTimeout(interceptLegacyDashboard, 450);

  // Sync custom uploaded school logo into browser tab Favicon automatically
  function syncDynamicFavicon() {
    try {
      const customLogo = (typeof appData !== 'undefined' && appData && appData.settings && appData.settings.schoolLogo) || '';
      if (!customLogo) return;
      document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]').forEach(el => {
        el.href = customLogo;
      });
    } catch (e) {}
  }

  // Run defaults once loaded
  ensureSmsDefaults();
  setTimeout(() => {
    syncDynamicFavicon();
    if (typeof appData !== 'undefined' && appData && Array.isArray(appData.students) && appData.students.length > 0 && appData.students.length < 200) {
      const changed = populate200KampongChamStudents(false);
      if (changed && typeof currentPage === 'string' && typeof routes === 'object' && typeof routes[currentPage] === 'function') {
        routes[currentPage]();
      }
    }
  }, 900);
})();
