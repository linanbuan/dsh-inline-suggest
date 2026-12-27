import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { apply, clean, generate, payload, valid } from '../index.js'

const prefs={enabled:true,provider:'test',model:'mini',effort:'high',delay:500,empty:true}
const input={history:[{role:'user',text:'开发完成了吗？'},{role:'assistant',text:'可以检查了'}],draft:''}
const modelController={catalog:async()=>({groups:[{id:'test',name:'Test',models:[
  {id:'mini',name:'Mini',reasoning:{efforts:[{id:'high',name:'高'}]}}]}]})}
const llm={prepareCall:async (config,signal)=>({
  config,async *stream(options){
    assert.equal(options.reasoningEffort,'high')
    assert.equal(options.model,'mini')
    assert.equal(options.sessionId,'session-test')
    assert.equal(options.signal,signal)
    assert.equal(options.tools,undefined)
    assert.deepEqual(JSON.parse(options.messages[0].content[0].text),input)
    yield {type:'reasoning-delta',index:0,text:'不得展示'}
    yield {type:'text-delta',index:1,text:'检查'}
    yield {type:'block-end',index:1,block:{type:'text',text:'检查一下'}}
    yield {type:'finish',reason:{kind:'stop'}}
  }
})}
test('reasoning and partial chunks never leak into the accepted text',async()=>{
  assert.equal(await generate(llm,prefs,payload(input),'',new AbortController().signal,'session-test'),'检查一下')
})
test('skip, quoted replies, repeated prefix and multiline output',()=>{
  assert.equal(clean('再帮我检查一下','再帮我'),'检查一下')
  assert.equal(clean('“检查一下”',''),'检查一下')
  assert.equal(clean('tests','Run'),' tests')
  for(const text of ['<skip>','/reset','foo\nbar','assistant: hello','x'.repeat(141)]) assert.equal(clean(text,''),'')
})
test('reject synthetic histories, oversized drafts and obvious secrets',()=>{
  for(const sample of [{history:[],draft:''},{...input,draft:'x'.repeat(1201)},
    {history:[{role:'tool',text:'hello'}],draft:'test'},{...input,draft:'password: abcdefg'}])
    assert.equal(payload(sample),null)
  assert.equal(valid({...prefs,delay:10}),false)
  assert.equal(valid({...prefs,provider:''}),false)
})
test('profile endpoint defaults off, checks model capabilities and saves preferences only',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'inline-test-'))
  const before=process.env.DSH_HOME
  process.env.DSH_HOME=dir
  t.after(()=>{ if(before===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=before })
  let route
  function boot(){
    apply({modelController,llm,connection:{fetch:{register(spec){route=spec.fetch;return ()=>{}}}},effect:fn=>fn()})
  }
  boot()
  const call=(body,headers={'content-type':'application/json','x-dsh-inline':'1'})=>route(
    new Request('http://localhost/api/inline-suggest',body?{method:'POST',headers,body:JSON.stringify(body)}:{}))
  assert.equal((await (await call()).json()).prefs.enabled,false)
  const req={action:'suggest',id:randomUUID(),sessionId:'session-test',...input}
  assert.equal((await call(req)).status,403)
  assert.equal((await call({action:'save',prefs},{})).status,403)
  assert.equal((await call({action:'save',prefs:{...prefs,effort:'missing'}})).status,400)
  assert.equal((await call({action:'save',prefs})).status,200)
  assert.equal((await call({...req,sessionId:'bad\nheader'})).status,400)
  boot()
  assert.deepEqual((await (await call()).json()).prefs,prefs)
  assert.equal((await (await call(req)).json()).suggestion,'检查一下')
  const stream=await call({...req,stream:true})
  assert.match(stream.headers.get('content-type'),/application\/x-ndjson/)
  const frames=(await stream.text()).trim().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(frames,[{partial:'检查'},{partial:'检查一下'},{suggestion:'检查一下'}])
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'storages/dsh-inline-suggest.json'))),prefs)
})


test('missing provider session errors use a safe diagnostic without exposing provider content',async()=>{
  const provider={prepareCall:async config=>({config,async *stream(){
    yield {type:'finish',reason:{kind:'error',failure:{status:400,message:'MissingSessionID'}}}
  }})}
  await assert.rejects(generate(provider,prefs,payload(input),'',new AbortController().signal,'session-test'),
    error=>error.suggestionCode==='session' && !error.message.includes('MissingSessionID'))
})

test('first readable text arrives before finish, thought and skip tokens stay hidden', async()=>{
  const seen=[]
  function provider(skip) {
    return {prepareCall:async config=>({config,async *stream(){
      yield {type:'reasoning-delta',index:0,text:'不显示推理'}
      yield {type:'text-delta',index:1,text:skip?'<sk':'再帮'}
      assert.deepEqual(seen,skip?[]:['再帮'])
      yield {type:'text-delta',index:1,text:skip?'ip>':'我检查'}
      yield {type:'finish',reason:{kind:'stop'}}
    }})}
  }
  for (const skip of [true,false]) {
    const result=await generate(provider(skip),prefs,payload(input),'',new AbortController().signal,'demo',part=>seen.push(part))
    assert.equal(result,skip?'':'再帮我检查')
    assert.deepEqual(seen,skip?[]:['再帮','再帮我检查'])
  }
})
