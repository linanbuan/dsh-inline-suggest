window.__ModuleLoader__.load({
  id: '@local/dsh-inline-suggest',
  factory: require => {
    const { createElement: h, useEffect, useState, useRef, useSyncExternalStore } = require('react')
    const listeners = new Set()
    let saved = null
    let fault = ''
    const failures = {
      session: '模型服务未收到会话标识，请刷新 DSH 窗口。',
      auth: '建议模型认证失败，请检查该服务的登录状态或凭据。',
      quota: '建议模型额度不足或请求过于频繁，请稍后再试。',
      request: '服务拒绝了请求，请检查模型及思考强度。',
      limit: '建议模型的推理超出长度限制，请降低思考强度。',
      timeout: '建议模型响应超时，请稍后再试。',
    }
    const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn) }
    const publish = prefs => { saved = prefs; for (const fn of listeners) fn() }
    async function api(body, signal = AbortSignal.timeout(25000), onPreview) {
      const options = body ? { method: 'POST', body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', 'x-dsh-inline': '1' } } : {}
      const res = await fetch('/api/inline-suggest', { ...options, cache: 'no-store', credentials: 'include', signal })
      if (!res.ok) {
        const body = await res.json().catch(()=>({}))
        throw Object.assign(new Error('HTTP ' + res.status), { reason: body.error })
      }
      if (!onPreview || !res.headers.get('content-type')?.includes('application/x-ndjson')) return res.json()
      const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer=''
      try {
        for (;;) {
          const { value,done }=await reader.read()
          if (done) throw new Error('Incomplete suggestion')
          buffer+=value
          let end
          while ((end=buffer.indexOf('\n'))>=0) {
            const frame=JSON.parse(buffer.slice(0,end))
            buffer=buffer.slice(end+1)
            if (frame.error) throw Object.assign(new Error('Suggestion failed'),{reason:frame.error})
            if (typeof frame.suggestion==='string') return frame
            if (typeof frame.partial==='string') onPreview(frame.partial)
          }
        }
      } finally { reader.releaseLock() }
    }

    const css = `
    .dsis{max-width:700px;color:inherit;font-size:14px;line-height:1.55;--dsis-edge:color-mix(in srgb,currentColor 12%,transparent)}
    .dsis h2{font-size:20px;letter-spacing:-.02em;margin:0 0 8px}.dsis p{margin:4px 0 16px;opacity:.7;font-size:13px}
    .dsis .sheet{border:1px solid var(--dsis-edge);border-radius:14px;padding:0 18px}
    .dsis label{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:16px 0}
    .dsis label+label{border-top:1px solid var(--dsis-edge)}.dsis input{accent-color:#4377e9}
    .dsis select{background:transparent;color:inherit;border:1px solid var(--dsis-edge);padding:6px 10px;border-radius:8px;max-width:100%;font:inherit}
    .dsis option{background:Canvas;color:CanvasText}.dsis select:disabled{opacity:.55}
    .dsis input[type=checkbox]{appearance:none;width:36px;height:21px;border-radius:14px;background:color-mix(in srgb,currentColor 28%,transparent);color:inherit;cursor:pointer}
    .dsis input[type=checkbox]:checked{background:#4177e5}
    .dsis input[type=checkbox]:before{content:"";display:block;width:15px;height:15px;border-radius:50%;background:white;margin:3px;transition:transform .16s}
    .dsis input[type=checkbox]:checked:before{transform:translateX(15px)}
    .dsis button{color:inherit;padding:7px 15px;border-radius:9px;border:1px solid var(--dsis-edge);background:transparent;cursor:pointer;font:inherit}
    .dsis button.primary{background:#396ade;color:white;border-color:transparent}.dsis button:disabled{opacity:.5}
    .dsis footer{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:18px}.dsis small{font-size:12px}
    .dsis .example{display:flex;align-items:center;gap:6px;padding:12px 15px;margin:16px 0 22px;background:color-mix(in srgb,currentColor 5%,transparent);border-radius:10px}
    .dsis kbd,.dsis-preview kbd{border:1px solid currentColor;border-radius:5px;padding:1px 5px;font:500 11px/1.3 system-ui}
    .dsis-preview{display:flex;align-items:center;position:absolute;gap:7px;pointer-events:none;user-select:none;white-space:pre;opacity:.49;z-index:2}
    .dsis-preview span{overflow:hidden;text-overflow:ellipsis;white-space:pre;min-width:0}
    .dsis-preview[hidden]{display:none}
    [data-composer-card]:has(.dsis-preview:not([hidden])) [data-composer-placeholder]{visibility:hidden}
    `
    function Icon({size=16}) {
      return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
        strokeLinecap:'round',strokeLinejoin:'round',strokeWidth:1.85,'aria-hidden':true},
        h('path',{d:'M3 5h5M5.5 5v14M3 19h5M10 12h11m-4-4 4 4-4 4'}))
    }
    function Settings() {
      const [prefs,set] = useState(saved)
      const [models,list] = useState([])
      const [message,say] = useState('')
      const [busy,wait] = useState(false)
      const [reload,refresh] = useState(0)
      useEffect(() => {
        const controller = new AbortController()
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        say('读取模型中…')
        if (!prefs) api(null,signal).then(data => {publish(data.prefs); set(data.prefs)}).catch(() => say('配置读取失败，请刷新。'))
        api({action:'models'},signal).then(data => {
          list(data.models)
          say(data.models.length ? '' : '请先在 DSH 的模型设置中配置服务。')
        }).catch(() => { if (!controller.signal.aborted) say('模型读取失败，请刷新。') })
        return () => controller.abort()
      },[reload])
      const row = (name,control) => h('label',null,h('span',null,name),control)
      const button = h('button',{disabled:busy,onClick:()=>refresh(reload+1)},'刷新模型')
      if (!prefs) return h('div',{className:'dsis'},message,button)
      const index = models.findIndex(m => m.provider === prefs.provider && m.model === prefs.model)
      const current = models[index]
      const update = fields => { set({...prefs,...fields}); say('') }
      const toggle = key => h('input',{type:'checkbox',role:'switch',checked:prefs[key],disabled:busy,
        onChange:e=>update({[key]:e.target.checked})})
      const valid = current && (!prefs.effort || current.efforts.some(e=>e.id===prefs.effort))
      const save = async () => {
        wait(true)
        try {
          const data = await api({action:'save',prefs})
          fault=''
          publish(data.prefs)
          say('已保存')
        } catch { say('保存失败，请刷新并确认模型可用。') }
        finally { wait(false) }
      }
      const opt = (value,text) => h('option',{key:value,value},text)
      return h('section',{className:'dsis'},
        h('h2',null,'输入建议'),
        h('p',null,'回复结束后立即准备建议，打字时按停顿时间触发。按 Tab 写入草稿，按 Esc 忽略，按 Enter 只发送已输入的文字。'),
        h('div',{className:'example'},h('span',null,'再帮我',h('span',{style:{opacity:.48}},'检查一下边界条件')),h('kbd',null,'Tab')),
        h('div',{className:'sheet'},
          row('启用输入建议',toggle('enabled')),
          row('建议模型',h('select',{value:index,disabled:busy,onChange:e=>{
            const choice=models[Number(e.target.value)]
            if (choice) update({provider:choice.provider,model:choice.model,effort:''})
          }},h('option',{value:-1,disabled:true},!current && prefs.model ? prefs.model+'（不可用）':'选择模型'),
          models.map((m,i)=>opt(i,m.group+'  /  '+m.label)))),
          row('思考强度',h('select',{value:prefs.effort,disabled:busy || !current?.efforts.length,
            onChange:e=>update({effort:e.target.value})},opt('',current?.efforts.length?'模型默认':'模型默认 · 无可选档位'),
            current?.efforts.map(e=>opt(e.id,e.name)))),
          row('打字停顿',h('select',{value:prefs.delay,disabled:busy,onChange:e=>update({delay:Number(e.target.value)})},
            [250,350,500,1000,1500,2500,4000].map(t=>opt(t,t/1000+' 秒')))),
          row('回复结束后，在空输入框预测下一句',toggle('empty'))),
        h('p',{style:{marginTop:14}},'建议模型独立于主对话。启用后，最近 6 条对话的文本片段和当前草稿会发给所选模型，可能消耗额度。停顿时间越短，可能触发的请求越多。'),
        h('footer',null,h('button',{className:'primary',onClick:save,disabled:busy || (prefs.enabled&&!valid)},busy?'保存中…':'保存设置'),
          button,h('small',{role:'status'},message || (prefs.enabled && !valid ? '请选择可用模型和思考强度。' : fault))))
    }

    function recent(entries) {
      const history=[]
      for (let i=entries.length-1;i>=0 && history.length<6;i--) {
        const item=entries[i]
        if (item.type!=='event') continue
        const {type,data}=item.event
        const human=type==='user/message' && data.source?.kind==='user'
        if (!human && (type!=='assistant/message' || data.interrupted)) continue
        const blocks=human ? data.content : data.message?.content
        const text=blocks?.filter(b=>b.type==='text').map(b=>b.text).join('').trim()
        if (text) history.unshift({role:human?'user':'assistant',text:text.slice(-700)})
      }
      return history
    }

    // The preview belongs to the overlay slot. No editor node or hidden draft text is added.
    function place(host,preview,editor,draft) {
      const box=editor.getBoundingClientRect(), anchor=host.getBoundingClientRect()
      const style=getComputedStyle(editor)
      let x=box.left+parseFloat(style.paddingLeft), y=box.top+parseFloat(style.paddingTop)
      const line=parseFloat(style.lineHeight) || parseFloat(style.fontSize)*1.5
      if (draft) {
        const selection=window.getSelection()
        if (!selection?.rangeCount || !selection.isCollapsed || !editor.contains(selection.anchorNode)) return false
        const rect=selection.getRangeAt(0).getBoundingClientRect()
        if (!rect.height) return false
        x=rect.right+1
        y=rect.top+(rect.height-line)/2
      }
      const scroll=editor.closest('[data-input-scroll]')?.getBoundingClientRect() || box
      const width=box.right-x-3
      if (width<74 || y+line/2<scroll.top || y+line/2>scroll.bottom) return false
      Object.assign(preview.style,{left:(x-anchor.left)+'px',top:(y-anchor.top)+'px',maxWidth:width+'px',
        color:style.color,fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,
        letterSpacing:style.letterSpacing,lineHeight:line+'px'})
      return true
    }

    function mount(host, binding, input, actions, prefs, menu) {
      const card=host.closest('[data-composer-card]')
      if (!card) return
      const preview=host.querySelector('.dsis-preview')
      const label=preview.firstElementChild
      const {session,eventSource}=binding
      const scope=new AbortController()
      let cached
      let wasRunning = session.getSnapshot().running
      let warmRevision = null
      // Metadata and usage updates do not change the model input.
      let lastWindow, context, contextKey
      function readContext() {
        const next=eventSource.getSnapshot()
        if (next!==lastWindow) {
          const messages=recent(next.entries)
          const signature=JSON.stringify(messages)
          if (contextKey!==signature) {
            context={messages, id:next.revision}
            contextKey=signature
          }
          lastWindow=next
        }
        return context
      }
      let composing=false, pending, timer, offer, key, dismissed, frame, backoff=0
      const listen=(target,type,handler,capture=false)=>target.addEventListener(type,handler,{capture,signal:scope.signal})
      function reset() {
        clearTimeout(timer)
        if (pending) {
          pending.controller.abort()
          api({action:'cancel',id:pending.id}).catch(()=>{})
        }
        pending=offer=key=null
        label.textContent=''
        preview.hidden=true
      }
      function snapshot() {
        const editor=card.querySelector('[data-composer-input][contenteditable="true"]')
        if (!editor || composing || document.visibilityState==='hidden' ||
            editor.getAttribute('aria-disabled')==='true' || editor.querySelector('[data-composer-quote],[data-composer-chip],[data-composer-command]')) return
        const s=session.getSnapshot(), state=input.state.getSnapshot()
        if (document.activeElement!==editor && warmRevision===null) return
        if (s.running || s.removed || s.subagent || s.pendingSubmissions?.length || state.phase!=='plain' ||
            state.attachmentIds.length || state.occurrences.length || state.queue.length) return
        const draft=state.draft
        if ((!draft && (!prefs.empty || s.blank)) || (draft && !draft.trim()) || draft.length>1200 ||
            /(^|\s)[/@]\S*$|^\s*[/@]/.test(draft) || menu?.getSnapshot()?.open) return
        const context=readContext()
        const focused=document.hasFocus() && document.activeElement===editor
        const key=state.draftRev+':'+context.id
        // Only prefetch for a freshly finished visible conversation, never other tabs or old drafts.
        if (!focused && (draft || warmRevision!==context.id || !editor.getClientRects().length)) return
        const span=focused ? actions.captureInsertion() : null
        if (span && (span.start!==span.end || span.end!==draft.length || span.draftRev!==state.draftRev)) return
        return {editor,draft,span,context,key,focused}
      }
      function render(snap) {
        if (!offer || !snap?.focused || snap.key!==key || !place(host,preview,snap.editor,snap.draft)) {
          preview.hidden=true
          return
        }
        label.textContent=offer
        preview.hidden=false
      }
      async function request(expected) {
        const snap=snapshot()
        if (!snap || snap.key!==expected || expected!==key || Date.now()<backoff) return
        const history=snap.context.messages
        if (!snap.draft && history.at(-1)?.role!=='assistant') return
        const current={id:crypto.randomUUID(),controller:new AbortController()}
        pending=current
        try {
          const result=await api({action:'suggest',stream:true,id:current.id,sessionId:binding.sessionId,draft:snap.draft,history},
            AbortSignal.any([current.controller.signal,AbortSignal.timeout(24000)]),partial=>{
              if (pending!==current) return
              const live=snapshot()
              if (live?.key!==expected) return
              offer=partial
              render(live)
            })
          if (pending!==current || snapshot()?.key!==expected) return
          fault=''
          offer=result.suggestion
          cached={key:expected,text:offer,base:snap.draft,revision:snap.context.id}
          render(snapshot())
        } catch (error) {
          if (pending===current) {
            offer=null
            preview.hidden=true
            label.textContent=''
            fault=failures[error.reason] || '上次建议请求失败，请检查模型服务。'
            backoff=Date.now()+30000
          }
        } finally { if (pending===current) pending=null }
      }
      function sync() {
        const snap=snapshot()
        if (!snap || snap.key===dismissed) { reset(); return }
        if (snap.key===key) { render(snap); return }
        reset()
        key=snap.key
        if (cached?.key===key) {
          offer=cached.text
          render(snap)
        } else if (cached?.text && cached.revision===snap.context.id &&
                   snap.draft.startsWith(cached.base) && (cached.base+cached.text).startsWith(snap.draft)) {
          // Consume the matching prefix locally while the user types through a suggestion.
          offer=(cached.base+cached.text).slice(snap.draft.length)
          render(snap)
        } else {
          timer=setTimeout(()=>request(snap.key),snap.draft ? prefs.delay : 40)
        }
      }
      function schedule() {
        cancelAnimationFrame(frame)
        frame=requestAnimationFrame(sync)
      }
      function keydown(e) {
        if (e.defaultPrevented || e.isComposing || composing || e.keyCode===229 ||
            e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
        if (e.key==='Escape' && key) {
          if (!preview.hidden) { e.preventDefault(); e.stopPropagation() }
          dismissed=key
          cached=null
          reset()
          return
        }
        if (e.key!=='Tab' || preview.hidden || !offer) return
        const snap=snapshot()
        if (!snap?.focused || !snap.span || snap.key!==key || !snap.editor.contains(e.target)) { reset(); return }
        const text=offer
        reset()
        if (actions.insertText(text,snap.span)) {
          e.preventDefault()
          e.stopPropagation()
          // Lexical may publish the accepted revision at the end of this event.
          queueMicrotask(()=>{ const now=snapshot(); if (now?.draft===snap.draft+text) dismissed=now.key })
        }
      }
      const invalidate=()=>{ reset(); schedule() }
      function sessionChanged() {
        const running=session.getSnapshot().running
        if (running) warmRevision=null
        if (wasRunning && !running && prefs.empty && document.visibilityState==='visible' &&
            card.getClientRects().length && !input.state.getSnapshot().draft) {
          warmRevision=readContext().id
        }
        wasRunning=running
        schedule()
      }
      const stops=[session.subscribe(sessionChanged),eventSource.subscribe(schedule),input.state.subscribe(schedule)]
      if (menu?.subscribe) stops.push(menu.subscribe(schedule))
      listen(card,'keydown',keydown,true)
      listen(card,'focusin',schedule)
      function blur() {
        preview.hidden=true
        if (input.state.getSnapshot().draft || warmRevision===null) reset()
        schedule()
      }
      listen(card,'focusout',blur)
      listen(card,'input',invalidate)
      listen(card,'beforeinput',reset)
      listen(card,'compositionstart',()=>{ composing=true; reset() },true)
      listen(card,'compositionend',()=>{ composing=false; schedule() },true)
      listen(document,'selectionchange',schedule)
      listen(document,'visibilitychange',()=>{ if (document.hidden) { warmRevision=null; reset() } else schedule() })
      listen(window,'blur',blur)
      listen(window,'focus',schedule)
      listen(card,'scroll',schedule,true)
      const observer=new ResizeObserver(schedule)
      observer.observe(card)
      schedule()
      return () => {
        scope.abort()
        observer.disconnect()
        for (const stop of stops) stop()
        cancelAnimationFrame(frame)
        reset()
      }
    }

    function Overlay({sessionId,inputActions,binding,input,menu}) {
      const host=useRef()
      const prefs=useSyncExternalStore(subscribe,()=>saved)
      useEffect(()=>{
        if (prefs?.enabled && binding && input && inputActions)
          return mount(host.current,binding,input,inputActions,prefs,menu)
      },[sessionId,binding,input,inputActions,prefs,menu])
      return h('div',{ref:host,style:{position:'relative',height:0,pointerEvents:'none'},'aria-hidden':true},
        h('div',{className:'dsis-preview',hidden:true},h('span'),h('kbd',null,'Tab')))
    }
    function apply(ctx) {
      ctx.effect(()=>{
        const tag=document.createElement('style')
        tag.textContent=css
        document.head.appendChild(tag)
        const controller=new AbortController()
        api(null,controller.signal).then(data=>{ if (!saved) publish(data.prefs) }).catch(()=>{})
        return ()=>{controller.abort();tag.remove()}
      },'inline-suggest: style and preferences')
      const add=(name,opts,component)=>ctx.slots.inject(name,()=>ctx.slots.register(
        {name,id:'inline-suggest',...opts},component))
      add('settings.section',{order:26,label:()=> '输入建议'},Settings)
      add('settings.section.icon',{},Icon)
      add('conversation.input.overlay',{order:15,inject(sessionId){
        const binding=ctx.sessions.binding(sessionId)
        if (!binding) return {}
        return {binding,input:ctx.conversation.input.for(binding.ctx),menu:ctx.inputTriggers?.sessionOf(binding.ctx)?.menu}
      }},Overlay)
    }
    return {inject:['slots','sessions','conversation','inputTriggers'],apply}
  },
})
