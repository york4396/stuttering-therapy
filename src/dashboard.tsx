import { useChatKey } from './useChatKey'
import { Compare, Playback } from './Samples'
import { stages, type Stage } from './path'
import { rhythms } from './phrasing'
import { useState } from 'react'
import {
  Search, Play, CalendarDays, ChevronRight, ChevronLeft, Check, Clock3,
  ArrowUpRight, Trash2, Download, Sprout,
} from 'lucide-react'
import { exercises, historyLesson, sources, materialCount } from './content'
import { entryTitle, dateText, dayKey, downloadEntries, duration, localDate, pad, totalTime, weekDays, weekday, type Entry, type Settings } from './data'
import { Art, Modal, Time } from './ui'
import { dailyCount, dayIndex } from './materials'
import { MaterialPicker } from './MaterialPicker'

type Start = (id:string,index?:number,stage?:Stage)=>void
type Close = { close: () => void }

export function Home({ now, records, start, goToHistory }: {
  now: Date; records: Entry[]; start: () => void; goToHistory: () => void
}) {
  const finished=records.some(e=>e.daily && e.date===dayKey(now))
  const index=dayIndex(now)
  const reading=exercises.phrasing.materials[index]
  const scene=exercises.dialogue.materials[index]
  const hour = now.getHours()
  const greeting = hour < 5 ? '夜深了' : hour < 9 ? '早上好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const days = weekDays(now)
  const thisWeek = records.filter(e => e.date >= dayKey(days[0]) && e.date <= dayKey(days[6]))
  return <>
    <section className="hero">
      <div className="hero-content">
        <div className="today"><CalendarDays size={17} />{dateText(now)}<span>{weekday(now)}</span></div>
        <h1>{finished ? '今天的练习完成了' : greeting + '，慢慢来'}
          <svg className="rays" viewBox="0 0 38 37" fill="none" aria-hidden="true">
            <path d="M5 15Q7 11 8.5 4M15 20L28 9M21 29L34 27" stroke="#eea13f" strokeWidth="4.5" strokeLinecap="round"/>
          </svg>
        </h1>
        <p>朗读　→　语音对话　→　回顾</p>
        <button className="primary hero-button" onClick={start}>
          <Play fill="currentColor" size={17}/>{finished?'再练一次':'开始练习'}
        </button>
      </div>
    </section>
    <div className="dashboard">
      <section className="card today-plan">
        <div className="spread"><h2>今日主题</h2><span>{scene.topic}</span></div>
        <div className="daily-preview">
          <Art index={exercises.phrasing.art}/>
          <div><h3>读一读 · {reading.title}</h3><p>{reading.preview}</p></div>
        </div>
        <div className="daily-preview">
          <Art index={exercises.dialogue.art}/>
          <div><h3>聊一聊 · {scene.title}</h3><p>{scene.prompts[1]}</p></div>
        </div>
      </section>
      <section className="card weekly">
          <div className="spread">
            <h2>本周练习</h2>
            <button className="text-button link" onClick={goToHistory}>查看记录<ChevronRight size={16}/></button>
          </div>
          <div className="week-days">{days.map((day,i) => {
            const checked = thisWeek.some(e => e.date === dayKey(day))
            const today = dayKey(day) === dayKey(now)
            return <div key={i} className={(today ? 'current ' : '') + (checked ? 'checked' : '')}
              aria-label={dateText(day) + (today ? ' 今天' : '') + (checked ? ' 已练习' : '')}>
              <span>{'一二三四五六日'[i]}</span>
              <b>{checked ? <Check strokeWidth={2.6} size={18}/> : day.getDate()}</b>
            </div>
          })}</div>
          <Stats records={thisWeek}/>
        </section>
    </div>
  </>
}

function Stats({ records }: { records: Entry[] }) {
  const seconds = totalTime(records)
  return <div className="stats">
    <div><strong>{new Set(records.map(r => r.date)).size}</strong> 天<span>练习天数</span></div>
    <div><strong>{records.length}</strong> 次<span>练习次数</span></div>
    <div><strong>{seconds && seconds < 60 ? seconds : Math.floor(seconds / 60)}</strong> {seconds && seconds < 60 ? '秒' : '分钟'}<span>练习时长</span></div>
  </div>
}

export function Library({ start }: { start: Start }) {
  const [group, setGroup] = useState('全部')
  const [choosing, setChoosing] = useState(false)
  return <section className="section-page">
    <div className="spread"><h1>练习库</h1>
      <button className="secondary find-material" onClick={() => setChoosing(true)}><Search size={17}/>查找素材</button>
    </div>
    <p>可单独练一项，也可以从 {materialCount} 组素材中挑选。</p>
    {choosing && <MaterialPicker close={() => setChoosing(false)} choose={(id, index) => start(id,index)}/>}
    <div className="pills">
      {['全部', '发声技巧', '朗读表达', '日常沟通'].map(label =>
        <button key={label} aria-pressed={group === label} onClick={() => setGroup(label)}>{label}</button>)}
    </div>
    <div className="library-grid">
      {Object.entries(exercises).filter(([,e]) => group === '全部' || group === e.group).map(([id,lesson]) =>
        <button key={id} className="card library-card" onClick={() => start(id)}>
          <div className="spread"><Art index={lesson.art}/><Time minutes={lesson.minutes}/></div>
          <h2>{lesson.name}</h2>
          <p>{lesson.intro}</p>
          <div className="spread"><span>{lesson.materials.length} 组素材</span><span className="link inline">开始练习<ChevronRight size={16}/></span></div>
        </button>
      )}
    </div>
    {group==='全部'&&<section className="card extras"><h2>更多练习</h2>
      {([0,1,4] as const).map(n=><button className="spread" key={n}
        onClick={()=>start(stages[n].lesson,undefined,n)}>
        <span>{stages[n].title}<small>{stages[n].hint}</small></span>
        <ChevronRight size={17}/>
      </button>)}
    </section>}
  </section>
}

export function History({ now, records, remove, practice }: {
  now: Date; records: Entry[]; remove: (id: string) => Promise<void>; practice: () => void
}) {
  const [offset, setOffset] = useState(0)
  const [all, setAll] = useState(false)
  const [removing,setRemoving]=useState(false)
  const [deleting, setDeleting] = useState<Entry>()
  const days = weekDays(now,offset)
  const filtered = all ? records : records.filter(e => e.date >= dayKey(days[0]) && e.date <= dayKey(days[6]))
  const dates = Array.from(new Set(filtered.map(e => e.date)))
  return <section className="section-page history">
    <div className="spread"><h1>练习记录</h1>
      <button className="text-button" disabled={!records.length} onClick={() => downloadEntries(records)}><Download size={17}/>导出全部</button>
    </div>
    <p>看看练过哪些内容，回顾当时想说的话。</p>
    <Compare records={records}/>
    <div className="history-filter spread">
      <div className="pills">
        <button onClick={() => { setAll(false); setOffset(0) }} aria-pressed={!all}>按周查看</button>
        <button onClick={() => setAll(true)} aria-pressed={all}>全部记录</button>
      </div>
      {!all && <div className="inline week-controls">
        <button className="icon-btn" aria-label="上一周" onClick={() => setOffset(offset - 1)}><ChevronLeft size={20}/></button>
        {days[0].getFullYear()}年{dateText(days[0])} 至 {dateText(days[6])}
        <button className="icon-btn" aria-label="下一周" disabled={offset === 0} onClick={() => setOffset(offset+1)}><ChevronRight size={20}/></button>
      </div>}
    </div>
    <div className="card summary"><Stats records={filtered}/></div>
    {!filtered.length && <div className="card empty">
      <Sprout size={38}/><h2>{records.length ? '这一周没有练习记录' : '还没有练习记录'}</h2>
      <p>{records.length ? '切换到其他周，或者看看全部记录。' : '练习结束后保存，就能在这里看到你的记录。'}</p>
      <button className="primary" onClick={records.length ? () => setAll(true) : practice}>{records.length ? '查看全部' : '去练习'}</button>
    </div>}
    {dates.map(date => <div key={date} className="history-day">
      <h3>{date.replaceAll('-', ' / ')}　{weekday(localDate(date))}</h3>
      {filtered.filter(e => e.date === date).map(e => {
        const t = new Date(e.at)
        return <div className="card entry" key={e.id}>
          <Art index={historyLesson(e.lesson).art}/>
          <div className="entry-copy">
            <h3>{entryTitle(e)} <small>· {e.set}</small></h3>
            <div className="inline metadata">{pad(t.getHours())}:{pad(t.getMinutes())}<span className="time"><Clock3 size={15}/>{duration(e.seconds)}</span>
              {e.feeling && <span className="feeling">{e.feeling}</span>}
            </div>
            {(e.expression||e.ease||e.challenge)&&<p className="small">{[e.expression,e.ease,e.challenge].filter(Boolean).join(' · ')}</p>}
            {e.sample&&<Playback entry={e}/>}
            {e.note && <p>{e.note}</p>}
          </div>
          <button className="icon-btn" aria-label="删除这条记录" onClick={() => setDeleting(e)}><Trash2 size={18}/></button>
        </div>
      })}
    </div>)}
    {deleting && <Modal title="删除这条记录？" close={() => setDeleting(undefined)}>
      <p>这次「{entryTitle(deleting)}」的时长、笔记和已选录音将被移除，删除后无法恢复。</p>
      <div className="actions"><button className="secondary" onClick={() => setDeleting(undefined)}>取消</button>
        <button className="primary danger" disabled={removing} onClick={async () => {
          setRemoving(true)
          await remove(deleting.id)
          setRemoving(false)
          setDeleting(undefined)
        }}>{removing?'删除中…':'确认删除'}</button></div>
    </Modal>}
  </section>
}

export function Guide({ close }: Close) {
  return <Modal title="练习指南" close={close} wide>
    <div className="guide">
      <p>慢慢说为有长期口吃经历的成年人提供自主练习。目标是更自在地表达想法，允许停顿、重复或卡住。它不能诊断、替代言语治疗或保证消除口吃。</p>
      <h3>第一次，可以这样开始</h3>
      <ol>
        <li><b>挑一件想说的事。</b>比如在咖啡店点一杯自己喜欢的饮品。只想练对话，也可以直接从练习库开始。</li>
        <li><b>从短词组读到一整段。</b>选「2–3 字」「7–8 字」或「自然读」。切换分组时会换一篇文章。</li>
        <li><b>带到生活中。</b>先独自排练，再和信任的人试一试。准备好后，在真实场景中说出你想说的那句话。</li>
        <li><b>听听自己的感受。</b>可以记下“我说出了想要的口味”。隔几天回看，选择对你有用的练习。休息和缩短练习都可以。</li>
      </ol>
      <h3>今日练习</h3>
      <p>读完今天的短文，点「进入对话」聊聊同一个话题。想重读原文时点「返回朗读」。聊完点「完成练习」，可以记录感受，也可以直接点「保存记录」。想单独练一项，或试试古文短读、看图表达和生活实践，可以去「练习库」。</p>
      <h3>每天练什么</h3>
      <p>按本机日期每天为朗读和对话推荐同一个生活场景，{dailyCount} 天后循环。当天可以重复，也可以点「下一组」。在练习库里点「查找素材」可以按主题筛选或搜索，如“快递”“面试”。</p>
      <p>时间、地点、业务和号码都是模拟内容。可以换成家乡的说法，或编个名字、号码来练习，不必输入个人信息。</p>
      <h3>录音和回听</h3>
      {window.ManmanAudio?.listen&&<p>戴好耳机，先调低音量。点「开启耳返」即可边说边听，也可以调整延迟。换组和继续对话时耳返保持开启。切到后台会暂停耳返，切回后恢复。蓝牙耳机本身可能有延迟。</p>}
      <p>朗读和对话都能录音、回听或重录。想留下某段录音，请在进入下一环节前点「选作对比录音」。每条记录可保留一段，导出的文字不含音频。练习时长可在记录里查看，切到后台和回顾的时间不计入。</p>
      <h3>练习情景对话</h3>
      <p>选一个话题，按自己的节奏回答。{window.ManmanAudio ? '点「语音回答」，说完点「发送」，手机会自动转成文字发给陪练。没说清楚的地方，可以在下一轮补充。' : '点「输入回答」后，可以打字或使用输入法的语音功能。'}{window.ManmanChat && '在「设置 → 在线 AI 对话」一次配置 DeepSeek 密钥。回复由 AI 生成，可能有误。点「改用预设」可在本次对话中离线练习。'}对话内容不会写进练习记录。</p>
      <h3>什么时候寻求帮助</h3>
      <p>建议找熟悉成人口吃的言语语言治疗师做个体评估，尤其当口吃让你回避交流、感到困扰，或影响工作和生活时。未成年人应由监护人陪同寻求专业评估。</p>
      <p><b>如果突然出现新的说话困难，或伴有脸歪、一侧肢体无力等症状，请立即拨打当地急救电话。</b></p>
      <h3>资料来源</h3>
      <p>中文例句、组合和时间由本应用编排，未经临床验证。以下资料介绍相关方法与适用范围。</p>
      {sources.map(([name, desc, url]) => <a className="source" key={url} href={url} target="_blank" rel="noreferrer">
        {name}<ArrowUpRight size={15}/><span>{desc}</span>
      </a>)}
    </div>
  </Modal>
}

export function Preferences({ close, value, change, clear, hasRecords }: Close & {
  value: Settings; change: (v: Settings) => void; clear: () => Promise<void>; hasRecords: boolean
}) {
  const chatReady=useChatKey()
  const [clearing,setClearing]=useState(false)
  const [confirming,setConfirming] = useState(false)
  if (confirming) return <Modal title="清空全部练习记录？" close={() => setConfirming(false)}>
    <p>所有练习记录和已选录音都会从本机删除，无法恢复。可先导出文字记录，导出文件不含录音。</p>
    <div className="actions">
      <button className="secondary" onClick={() => setConfirming(false)}>取消</button>
      <button className="primary danger" disabled={clearing} onClick={async () => {setClearing(true);await clear();close()}}>{clearing?'清空中…':'确认清空'}</button>
    </div>
  </Modal>
  return <Modal title="设置" close={close}>
    <label className="preference spread">分句朗读 · 每组长度
      <select aria-label="每组长度" value={value.rhythm} onChange={e => change({ ...value, rhythm:Number(e.target.value) })}>
        <option value={-1}>跟随步骤</option>
        {rhythms.map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {window.ManmanChat && <div className="preference ai-settings">
      <div className="spread">
        <h3>在线 AI 对话</h3>
        <button className="secondary" onClick={()=>window.ManmanChat?.configure()}>{chatReady?'管理密钥':'配置密钥'}</button>
      </div>
      <p>DeepSeek Flash · {chatReady?'已配置，按用量计费。':'未配置，可离线练习。'}</p>
      <p>密钥只需配置一次。点「发送」时，DeepSeek 会收到场景和在线对话文字。语音在本机识别。</p>
      <div className="inline">
        <a href="https://platform.deepseek.com/api_keys" rel="noreferrer">获取密钥<ArrowUpRight size={14}/></a>
        <a href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/" rel="noreferrer">费用说明<ArrowUpRight size={14}/></a>
        <a href="https://cdn.deepseek.com/policies/zh-CN/deepseek-open-platform-privacy-policy.html" rel="noreferrer">隐私政策<ArrowUpRight size={14}/></a>
      </div>
    </div>}
    {window.ManmanPlay && <div className="preference spread">
      <div>应用更新<p>Google Play · v{window.ManmanPlay.version()}</p></div>
      <button className="secondary" onClick={() => window.ManmanPlay?.checkForUpdate()}>检查更新</button>
    </div>}
    {!window.ManmanPlay && window.ManmanAndroid?.version && <div className="preference">
      <div className="spread">
        <h3>当前版本 · v{window.ManmanAndroid.version()}</h3>
        {window.ManmanUpdate && <button className="secondary" onClick={() => window.ManmanUpdate?.start()}>
          <Download size={17}/>一键更新
        </button>}
      </div>
      <p>有新版时自动下载。按系统提示确认安装，原有练习记录会保留。</p>
    </div>}
    <div className="preference"><h3>数据与隐私</h3>
      <p>{window.ManmanAndroid ? '练习记录仅保存在本机应用内。卸载或清除应用数据可能导致记录丢失，建议定期导出。' : '练习记录仅保存在当前浏览器，使用同一浏览器的人可能看到。清除网站数据、切换设备或使用无痕窗口可能导致记录丢失。'}</p>
      <p>练习进度和对话文字会暂存在本机，方便回来接着练。保存记录或放弃练习后会清除暂存内容。</p>
      <p>{window.ManmanAudio?.listen ? '录音和耳返需要麦克风权限。单独开启耳返不会保存声音。' : '录音需要麦克风权限。'}录音默认临时保留。手动选作对比并保存的录音只在本机保存，删除对应记录可一并删除。</p>
      {window.ManmanChat && <p>密钥仅在本机加密保存，验证时会向 DeepSeek 查询余额。平台可能将去标识化后的输入输出用于训练。录音和笔记不会上传。更新通过 GitHub 下载。</p>}
      <button className="text-button delete" disabled={!hasRecords} onClick={() => setConfirming(true)}><Trash2 size={16}/>清空练习记录</button>
    </div>
    <div className="actions"><button className="primary" onClick={close}>完成</button></div>
  </Modal>
}
