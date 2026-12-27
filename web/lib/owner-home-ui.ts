/**
 * Presentation only, for the owner home and the AI usage page. Colours come from the Bright Lab tokens of the
 * public site (app/silver.css); the ones the owner pages did not have yet are repeated here.
 * The strict policy of these pages allows no style attribute, so a bar gets its length from a class: `p37` is 37%.
 */
const lengths = Array.from({ length: 101 }, (_, value) => `.p${value}{--p:${value}%}`).join("");

export const OWNER_HOME_CSS = `
:root{--body:#454c62;--ok:#22b07d;--ok-soft:#e3f6ee;--ok-ink:#13805a;--warn-soft:#fdf0e1;--err-soft:#fde8ea;--mute-soft:#f1f2f7;--interactive-edge:#c9cdf0;--shadow-card:0 1px 2px rgb(21 26 45 / 4%),0 8px 28px rgb(76 82 140 / 7%);--pagehero:radial-gradient(50% 90% at 4% 0%,#e3eaff 0,rgb(227 234 255 / 0) 72%),radial-gradient(40% 90% at 98% 0%,#efe6ff 0,rgb(239 230 255 / 0) 72%),#fbfbfe;--glass-edge:rgb(255 255 255 / 95%);--mark:#4d4ad0;--font:"Pretendard Variable",Pretendard,-apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic",sans-serif}
:root[data-theme=dark]{--body:#c2c7d9;--ok:#3cc795;--ok-soft:rgb(34 176 125 / 16%);--ok-ink:#62d7a8;--warn-soft:rgb(217 130 43 / 18%);--err-soft:rgb(229 72 77 / 16%);--mute-soft:#232842;--interactive-edge:#3a4170;--shadow-card:none;--pagehero:radial-gradient(50% 90% at 4% 0%,rgb(88 104 240 / 24%) 0,rgb(88 104 240 / 0) 72%),radial-gradient(40% 90% at 98% 0%,rgb(138 95 230 / 18%) 0,rgb(138 95 230 / 0) 72%),#0f1220;--glass-edge:rgb(255 255 255 / 7%);--mark:#7f8cff}
body{font-family:var(--font)}.app-shell{overflow-x:clip}
${lengths}
.oh{display:grid;gap:56px;min-width:0;margin-bottom:56px;color:var(--body);font-size:16px;line-height:1.7}
.oh h1{color:var(--ink);font-size:clamp(34px,4.4vw,48px);font-weight:800;letter-spacing:-.04em;line-height:1.15}
.oh h2{color:var(--ink);font-size:clamp(24px,2.6vw,30px);font-weight:800;letter-spacing:-.035em;line-height:1.3}
.oh h3{color:var(--ink);font-size:19px;font-weight:700;letter-spacing:-.02em;line-height:1.4}
.oh a:hover{text-decoration:none}.oh b,.oh strong{color:var(--ink)}
.oh-hero{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(280px,1fr);align-items:center;gap:40px;margin:-24px calc(50% - 50vw) 0;padding:56px calc(50vw - 50%) 56px;border-bottom:1px solid var(--edge);background:var(--pagehero)}
.oh-hero[data-kind=page]{grid-template-columns:minmax(0,1fr);padding-block:40px}
.oh-crumb{margin-bottom:12px;color:var(--muted);font-size:14px}.oh-crumb a{color:var(--brand-ink);font-weight:600}.oh-crumb a:hover{text-decoration:underline}
.oh-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
.oh-chip{display:inline-flex;align-items:center;gap:8px;min-height:28px;padding:2px 12px;border-radius:999px;background:var(--mute-soft);color:var(--body);font-size:13px;font-weight:600}
.oh-chip[data-tone=brand]{background:var(--brand-soft);color:var(--brand-ink)}.oh-chip[data-tone=ok]{background:var(--ok-soft);color:var(--ok-ink)}.oh-chip[data-tone=warn]{background:var(--warn-soft);color:var(--warn)}
.oh-lead{max-width:60ch;margin-top:16px;font-size:17px}.oh-lead+.oh-chips{margin:20px 0 0}
.oh-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}
.oh-primary,.oh-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 24px;border-radius:999px;font-size:16px;font-weight:700;transition:border-color 160ms ease,filter 160ms ease,color 160ms ease}
.oh-primary{background:var(--brand);color:#fff;box-shadow:0 4px 14px rgb(88 104 240 / 20%)}.oh-primary:hover{filter:brightness(1.05)}[data-theme=dark] .oh-primary{box-shadow:none}
.oh-button{border:1px solid var(--edge-strong);background:var(--paper);color:var(--ink);font-weight:600}.oh-button:hover{border-color:var(--brand-ink);color:var(--brand-ink)}
.oh-glance{margin:0;padding:24px 28px;border:1px solid var(--glass-edge);border-radius:24px;background:var(--glass);box-shadow:var(--shadow-card);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.oh-glance>div{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding:12px 0}.oh-glance>div+div{border-top:1px solid var(--edge)}
.oh-glance dt{flex:none;color:var(--muted);font-size:14px}.oh-glance dd{display:flex;align-items:baseline;gap:10px;margin:0;color:var(--ink);font-size:15px;font-weight:700;text-align:right}
.oh-dot{flex:none;align-self:center;width:10px;height:10px;border-radius:50%;background:var(--muted)}
.oh-dot[data-state=ok]{background:var(--ok);box-shadow:0 0 0 4px var(--ok-soft)}.oh-dot[data-state=warn]{background:var(--warn);box-shadow:0 0 0 4px var(--warn-soft)}.oh-dot[data-state=bad]{background:var(--err);box-shadow:0 0 0 4px var(--err-soft)}.oh-dot[data-state=unknown]{border:2px solid var(--muted);background:transparent}
.oh-section{display:grid;gap:24px;min-width:0}
.oh-head{display:flex;align-items:end;justify-content:space-between;flex-wrap:wrap;gap:8px 24px}.oh-head p{margin-top:8px;color:var(--muted);font-size:15px;max-width:70ch}
.oh-more{display:inline-flex;align-items:center;min-height:44px;color:var(--brand-ink);font-size:15px;font-weight:600}.oh-more:hover{text-decoration:underline}
.oh-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin:0;padding:0;list-style:none}
.oh-card{display:flex;flex-direction:column;gap:8px;height:100%;min-width:0;padding:24px;border:1px solid var(--edge);border-radius:24px;background:var(--paper);box-shadow:var(--shadow-card);color:var(--body);transition:border-color 160ms ease}
a.oh-card:is(:hover,:focus-visible){border-color:var(--interactive-edge)}a.oh-card:is(:hover,:focus-visible) h3{color:var(--brand-ink)}
.oh-card p{color:var(--muted);font-size:15px;line-height:1.65}
.oh-icon{display:grid;place-items:center;width:48px;height:48px;margin-bottom:8px;border-radius:16px;background:var(--brand-soft);color:var(--brand-ink)}.oh-icon svg{display:block}
.oh-foot{margin-top:auto;padding-top:12px;color:var(--brand-ink);font-size:14px;font-weight:600}
.oh-card[data-locked]{background:var(--panel);box-shadow:none}.oh-card[data-locked] .oh-icon{background:var(--mute-soft);color:var(--muted)}.oh-card[data-locked] .oh-foot{color:var(--muted)}
.oh-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin:0;padding:0;list-style:none}
.oh-tile{min-width:0;padding:20px 24px;border:1px solid var(--edge);border-radius:16px;background:var(--paper);box-shadow:var(--shadow-card)}
.oh-tile>span{color:var(--muted);font-size:14px;font-weight:600}
.oh-tile>strong{display:block;margin:4px 0 2px;font-size:30px;font-weight:800;letter-spacing:-.03em;line-height:1.25;font-variant-numeric:tabular-nums}.oh-tile>strong small{margin-left:4px;color:var(--muted);font-size:15px;font-weight:600;letter-spacing:0}
.oh-tile p{color:var(--muted);font-size:14px;font-variant-numeric:tabular-nums}.oh-tile p b{font-weight:700}
.oh-panel{min-width:0;padding:28px;border:1px solid var(--edge);border-radius:24px;background:var(--paper);box-shadow:var(--shadow-card)}
.oh-panel>h3+p{margin-top:4px;color:var(--muted);font-size:14px}
.oh-panel>summary{display:flex;align-items:center;min-height:44px;margin:-12px 0;color:var(--brand-ink);font-size:15px;font-weight:600;cursor:pointer}.oh-panel[open]>summary{margin-bottom:8px}
.oh-panel>p+.oh-scroll,.oh-panel>h3+.oh-scroll{margin-top:16px}
.oh-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
.oh-notice{padding:16px 20px;border-radius:16px;background:var(--warn-soft);color:var(--ink);font-size:15px}.oh-notice strong{display:block}
.oh-limits{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin:20px 0 0;padding:0;list-style:none}
.oh-limits li>span{display:flex;justify-content:space-between;gap:12px;color:var(--muted);font-size:14px}.oh-limits li b{font-variant-numeric:tabular-nums}
.oh-meter{display:block;height:8px;margin-top:8px;border-radius:999px;background:var(--mute-soft);overflow:hidden}.oh-meter>span{display:block;width:var(--p);height:100%;border-radius:999px;background:var(--mark)}
.oh-chart{margin:0;min-width:0}.oh-chart figcaption{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 16px}
.oh-chart figcaption>b{font-size:22px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.oh-plot{position:relative;display:flex;align-items:flex-end;gap:2px;height:168px;margin:44px 0 0 56px;border-bottom:1px solid var(--edge-strong)}
.oh-line{position:absolute;left:0;right:0;height:0;border-top:1px solid var(--edge)}.oh-line[data-at=top]{top:0}.oh-line[data-at=mid]{top:50%}.oh-line[data-at=base]{bottom:-1px;border:0}
.oh-line>span{position:absolute;right:calc(100% + 8px);top:-9px;color:var(--muted);font-size:12px;line-height:18px;white-space:nowrap;font-variant-numeric:tabular-nums}
.oh-col{position:relative;z-index:1;display:flex;flex:1 1 0;align-items:flex-end;justify-content:center;min-width:0;height:100%}
.oh-col>i{display:block;width:100%;max-width:24px;height:var(--p);border-radius:4px 4px 0 0;background:var(--mark)}
.oh-col:hover{background:color-mix(in srgb,var(--mark) 10%,transparent)}
.oh-tip{position:absolute;z-index:2;bottom:calc(100% + 8px);left:50%;display:none;padding:4px 12px;border-radius:8px;background:var(--ink);color:var(--bg);font-size:13px;line-height:1.6;white-space:nowrap;transform:translateX(-50%);pointer-events:none}.oh-tip b{color:inherit;font-weight:700;margin-right:8px}
.oh-col:hover .oh-tip{display:block}.oh-col:nth-child(-n+9) .oh-tip{left:0;transform:none}.oh-col:nth-last-child(-n+6) .oh-tip{left:auto;right:0;transform:none}
.oh-blank{position:absolute;inset:0;display:grid;place-items:center;color:var(--muted);font-size:14px}
.oh-axis{display:flex;justify-content:space-between;margin:8px 0 0 56px;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
.oh-fold{margin-top:20px;border-top:1px solid var(--edge)}.oh-fold>summary{display:flex;align-items:center;min-height:44px;color:var(--brand-ink);font-size:14px;font-weight:600;cursor:pointer}
.oh-scroll{overflow-x:auto}
.oh-table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.oh-table caption{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.oh-table th,.oh-table td{padding:10px 12px;border-bottom:1px solid var(--edge);text-align:right;white-space:nowrap}.oh-table :is(th,td):first-child{padding-left:0;text-align:left}.oh-table :is(th,td):last-child{padding-right:0}
.oh-table thead th{color:var(--muted);font-size:13px;font-weight:600}.oh-table tbody th{color:var(--ink);font-weight:600}.oh-table tfoot :is(th,td){border-bottom:0;color:var(--ink);font-weight:700}
.oh-tabs{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:999px;background:var(--mute-soft)}
.oh-tabs a{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:999px;color:var(--muted);font-size:14px;font-weight:600}.oh-tabs a:hover{color:var(--ink)}.oh-tabs a[aria-current]{background:var(--paper);color:var(--ink);box-shadow:var(--shadow-card)}
.oh-shares{display:grid;gap:14px;margin:20px 0 0;padding:0;list-style:none}
.oh-shares li{display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr) 5.5em;align-items:center;gap:12px;font-size:14px}.oh-shares li>b{text-align:right;font-variant-numeric:tabular-nums}.oh-shares .oh-meter{margin:0}
.oh-notes{display:grid;gap:8px;margin:16px 0 0;padding-left:20px;color:var(--muted);font-size:14px}.oh-notes a{color:var(--brand-ink);text-decoration:underline}
.oh-status{display:grid;gap:24px;min-width:0}
.oh-status .owner-scope>summary{display:flex;align-items:center;min-height:44px;margin:-12px 0;color:var(--brand-ink);font-size:15px;font-weight:600;cursor:pointer}.oh-status .owner-scope[open]>summary{margin-bottom:16px}.oh-status .owner-scope h3{font-size:17px}
.oh-status .owner-heading{margin:0}.oh-status .owner-heading p,.oh-status .owner-card-heading p{font-size:15px}
.oh-status .owner-card{padding:28px;border-color:var(--edge);border-radius:24px;background:var(--paper);box-shadow:var(--shadow-card)}
.oh-status .owner-metrics{gap:16px}.oh-status .owner-metric{padding:20px 24px;border-radius:16px;box-shadow:var(--shadow-card)}
.oh-status .owner-metric>span{font-size:14px;font-weight:600}.oh-status .owner-metric strong{font-size:22px;font-weight:800}.oh-status .owner-metric p{font-size:13px}
.oh-status :is(.button,button){min-height:44px;padding:8px 18px;border-color:var(--edge-strong);border-radius:999px;font-size:14px;font-weight:600}
.oh-status .owner-notice{padding:16px 20px;border-radius:16px;font-size:14px}.oh-status .owner-notice>strong{font-size:15px}
.oh-status .owner-caption,.oh-status .owner-freshness,.oh-status .owner-registry p{font-size:13px}.oh-status .owner-sources>div{font-size:14px}
.oh-status .owner-badge{padding:2px 10px;border:0;border-radius:999px;background:var(--mute-soft);font-size:12px;font-weight:600}
.oh-status .log-meta,.oh-status .owner-origin{font-size:12px}.oh-status .log-entry h3{font-size:16px}.oh-status .log-entry p{font-size:14px}.oh-status .owner-empty{border-radius:16px}.oh-status .owner-empty p{font-size:14px}
@media(max-width:960px){.oh-hero{grid-template-columns:minmax(0,1fr);gap:28px;padding-block:40px}.oh-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.oh-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.oh-two{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.oh{gap:40px;margin-bottom:40px}.oh-hero{margin-top:-16px;padding-block:32px}.oh-cards{grid-template-columns:minmax(0,1fr);gap:16px}.oh-card,.oh-panel,.oh-status .owner-card{padding:20px;border-radius:20px}.oh-limits{grid-template-columns:minmax(0,1fr);gap:16px}.oh-tile{padding:16px 18px}.oh-tile>strong{font-size:26px}.oh-plot{height:140px;gap:1px}.oh-primary,.oh-button{flex:1 1 auto}.oh-shares li{grid-template-columns:minmax(0,1fr) 5.5em}.oh-shares .oh-meter{grid-column:1/-1;grid-row:2}}
@media(max-width:380px){.oh-tiles{grid-template-columns:minmax(0,1fr)}}
`;
