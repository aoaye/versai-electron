import { inStandby } from '../standby'
import type { StagePayload } from '../../shared/types'
import { parseChordSymbol } from '../../shared/songModel/chordParse'
import { transposeAndRender } from '../../shared/songModel/chordRender'

type Feed = {
  text: string
  next: string
  key: string
  chords: string[][]
  mode: string
  timer: number | null
}
export function clearBrowserStage(): void {
  feed = null
}
let feed: Feed | null = null
export function rememberBrowserStage(payload: StagePayload): void {
  const mode = payload.isBlackout
    ? 'Blackout'
    : payload.isClear
      ? 'Clear'
      : payload.isLogoOnly
        ? 'Logo'
        : 'Live'
  const music = mode === 'Live' ? payload.browserStage : undefined
  feed = {
    mode: mode === 'Live' && payload.browserFrozen ? 'Frozen' : mode,
    text:
      mode === 'Live'
        ? (payload.liveOutputText || payload.activeLiveSlide?.text || '').slice(0, 4000)
        : '',
    next: music?.next?.slice(0, 4000) ?? '',
    timer: payload.isTimerActive ? payload.countdownTimeLeft : null,
    key: music?.key?.slice(0, 12) ?? '',
    chords: music?.chords ?? []
  }
}
export function browserStageValues(
  params?: Record<string, unknown>
): Record<string, string | number | null> {
  if (!feed || inStandby())
    return { mode: 'Waiting for Stage', text: '', next: '', chords: '', key: '', timer: null }
  const { chords, ...view } = feed
  const capo =
    typeof params?.capo === 'number' ? Math.max(0, Math.min(12, Math.floor(params.capo))) : 0
  const key = parseChordSymbol(view.key)
  const target =
    typeof params?.key === 'string' && /^[A-G][#b]?$/.test(params.key)
      ? parseChordSymbol(params.key)
      : key
  const known = key.status === 'ok' && key.quality !== 'nc'
  const numbers = known && params?.numbers === true
  const shift = numbers ? 0 : (known ? target.root - key.root : 0) - capo
  return {
    ...view,
    chords: chords
      .map((line) =>
        line
          .map(
            (c) =>
              transposeAndRender(c, shift, numbers ? 'nashville' : 'letter', { keyRoot: key.root })
                .rendered
          )
          .join('   ')
      )
      .join('\n')
      .slice(0, 2000)
  }
}

export const remotePage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VersAI Stage</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:60rem;padding:4vw;font:1rem system-ui;background:#101322;color:#fafaff;overflow-wrap:anywhere}header,form,nav,section{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap}header{justify-content:space-between;color:#afbbff}button,input,select,textarea{border-radius:.7rem;font:inherit;padding:.8rem;border:1px solid #596180;color:inherit;background:#1f2842;min-width:0;max-width:100%}button{background:#4656ba;min-height:48px;flex:1;font-weight:bold}button:disabled{opacity:.5}#words,#next,#music{white-space:pre-wrap}#words{font-size:clamp(1.7rem,5vw,4rem);font-weight:600}#music{color:#8ce5ce;font-size:1.6rem}#next{font-size:1.3rem;color:#bac1db}nav{position:sticky;bottom:0;background:#101322;padding:1rem 0}textarea{width:100%;margin-top:1rem}summary{padding:1rem 0} [hidden]{display:none}
</style><header><b>VersAI Stage</b><span id="status" role="status">Connecting…</span></header>
<form hidden><p>Enter the temporary code from Settings → Local Control. Use a trusted network.</p><input aria-label="Pairing code" required autocomplete="off" maxlength="8" placeholder="Pairing code"><button>Pair</button></form>
<main hidden><p id="clock"></p><p id="words"></p><p id="music"></p><p id="next"></p>
<details><summary>Musician view &amp; private notes</summary><section><label>Key <select id="key"><option value="">Original</option></select></label><label>Capo <input type="number" value="0" min="0" max="12" id="capo"></label><label><input type="checkbox" id="numbers"> Nashville</label></section><textarea placeholder="Personal notes for this session" aria-label="Personal notes"></textarea></details>
<nav hidden><button data-command="live.previous">Previous</button><button data-command="live.next">Next slide</button><button hidden data-command="live.freeze">Freeze</button><button hidden data-command="live.clear">Clear</button><button hidden data-command="live.blackout">Blackout</button></nav>
</main><script src="/stage.js"></script></html>`

export const remoteScript = `
const el=s=>document.querySelector(s), form=el('form'), main=el('main'), nav=el('nav'), statusText=el('#status')
let socket, token='', ready=false, pending='', serial=0, last=0
for(const key of 'C Db D Eb E F Gb G Ab A Bb B'.split(' ')) el('#key').add(new Option(key,key))
function send(type,fields){
 if(socket.readyState!==1)return ''
 const id=String(++serial)
 socket.send(JSON.stringify({v:1,type,id,...fields}))
 return id
}
function refresh(){
 if(ready)send('query',{queryId:'stage.current',params:{key:el('#key').value,capo:Number(el('#capo').value),numbers:el('#numbers').checked}})
}
function lock(value){for(const b of nav.children)b.disabled=value}
function connect(){
 const ws=socket=new WebSocket('ws://'+location.host+'/ws')
 ws.onopen=()=>send('hello',{supportedVersions:[1],clientName:'Browser Stage'})
 ws.onclose=()=>{
 ready=false;pending='';lock(true);main.hidden=form.hidden=true;statusText.textContent='Disconnected · retrying…'
 setTimeout(connect,2500)
 }
 ws.onmessage=e=>{
 const m=JSON.parse(e.data)
 if(m.type==='hello_ok'){
 if(token)send('auth',{token})
 else {form.hidden=false;statusText.textContent='Pair device'}
 }else if(m.type==='pair_ok'){token=m.token;send('auth',{token})}
 else if(m.type==='auth_ok'&&m.scopes.includes('browser_stage')){
 ready=true;form.hidden=true;last=Date.now();nav.hidden=!m.scopes.includes('slide_navigation');for(const b of [...nav.children].slice(2))b.hidden=!m.scopes.includes('browser_director')
 lock(true);refresh()
 }else if(m.type==='query_result'){
 const v=m.values
 last=Date.now();main.hidden=false
 statusText.textContent=v.mode
 el('#words').textContent=v.text
 el('#next').textContent=v.next?'Next · '+v.next:''
 el('#music').textContent=v.chords
 el('#clock').textContent=[v.key?'Source key · '+v.key:'',v.timer==null?'':(v.timer<0?'+':'')+Math.floor(Math.abs(v.timer)/60)+':'+String(Math.abs(v.timer)%60).padStart(2,'0')].filter(Boolean).join('   ')
 lock(!!pending)
 if(v.mode!=='Live')for(const b of [...nav.children].slice(0,2))b.disabled=true
 }else if(m.type==='command_result'){
 if(pending===m.id)pending=''
 if(!m.result.ok)statusText.textContent='Cue declined'
 }else if(['pair_denied','auth_denied','auth_required','auth_ok','error'].includes(m.type)){
 token='';ready=false;main.hidden=true;form.hidden=false;statusText.textContent='Request a new Stage code'
 }
 }
}
form.onsubmit=e=>{e.preventDefault();send('pair',{code:el('form input').value.trim().toUpperCase(),clientName:'Browser Stage'});form.reset()}
for(const b of nav.children)b.onclick=()=>{
 if(!ready||pending||Date.now()-last>2500)return
 lock(true)
 if(!['live.next','live.previous'].includes(b.dataset.command)&&!confirm('Toggle '+b.textContent+' on live output?'))return
 pending=send('command',{commandId:b.dataset.command})
}
setInterval(()=>{if(ready&&Date.now()-last>4000){main.hidden=true;socket.close()}else refresh()},750)
connect()
`
