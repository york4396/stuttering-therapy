import { Compare, Playback } from './Samples'
import { PathHome } from './Stages'
import type { Stage } from './path'
import { rhythms } from './phrasing'
import { useState } from 'react'
import {
  Search, Play, CalendarDays, ChevronRight, ChevronLeft, RefreshCw, Check, Clock3,
  SlidersHorizontal, ArrowUpRight, Trash2, BookOpen, Lightbulb, Download, Sprout, CircleCheck,
} from 'lucide-react'
import { defaultPlan, exercises, historyLesson, sources, tips, materialCount } from './content'
import { entryTitle, dateText, dayKey, downloadEntries, duration, localDate, pad, planLength, totalTime, weekDays, weekday, type Entry, type Settings } from './data'
import { Art, Modal, Time } from './ui'
import { dailyCount, dayIndex } from './materials'
import { MaterialPicker } from './MaterialPicker'

type Start = (lessons: string[], index?: number) => void
type Close = { close: () => void }

export function Home({ stage,openStage,now, records, plan, start, edit, goToHistory }: {
  stage:Stage; openStage:(n:Stage)=>void; now: Date; records: Entry[]; plan: string[]; start: Start; edit: () => void; goToHistory: () => void
}) {
  const done = records.filter(entry => entry.stage===undefined && entry.date === dayKey(now)).map(entry => entry.lesson)
  const remaining = plan.filter(id => !done.includes(id))
  const finished = remaining.length === 0
  const count = plan.length - remaining.length
  const hour = now.getHours()
  const greeting = hour < 5 ? '夜深了' : hour < 9 ? '早上好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const [tip, setTip] = useState(0)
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
        <p>{finished ? '谢谢你给自己留出了表达的时间。' :
          <>今天{count > 0 ? '还' : ''}有 <strong>{remaining.length}</strong> 项练习，预计 <strong>{planLength(remaining)}</strong> 分钟</>}</p>
        <button className="primary hero-button" onClick={() => finished ? goToHistory() : start(remaining)}>
          {finished ? <><BookOpen size={18}/>查看练习记录</> : <><Play fill="currentColor" size={17}/>{count ? '继续练习' : '开始练习'}</>}
        </button>
      </div>
    </section>
    <PathHome stage={stage} start={openStage} records={records}/>
    <div className="dashboard">
      <section className="today-plan">
        <div className="spread plan-heading">
          <div className="inline"><h2>今日计划</h2><span className="count" aria-label={'已完成 ' + count + ' 项，共 ' + plan.length + ' 项'}>{count} / {plan.length}</span></div>
          <button className="text-button" onClick={edit}><SlidersHorizontal size={16}/>调整计划</button>
        </div>
        <div className="lesson-list">
          {plan.map(id => {
            const lesson = exercises[id], completed = done.includes(id)
            const material = lesson.materials[dayIndex(now)]
            return <button key={id} className="card lesson" onClick={() => start([id])}>
              <Art index={lesson.art}/>
              <span className="lesson-copy"><span className="lesson-title">{lesson.name}</span><span className="intro"><b>{material.title}</b> · {material.preview}</span></span>
              {completed ? <span className="completed"><CircleCheck size={16}/>已完成</span> : <Time minutes={lesson.minutes}/>}
              <span className="next-circle"><ChevronRight size={21}/></span>
            </button>
          })}
        </div>
      </section>
      <aside>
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
        <section className="tip">
          <div className="spread"><h3><Lightbulb size={19}/>练习小贴士</h3>
            <button className="icon-btn" aria-label="换一条贴士" title="换一条贴士" onClick={() => setTip((tip + 1) % tips.length)}><RefreshCw size={16}/></button>
          </div>
          <p aria-live="polite">{tips[tip]}</p>
          <Art index={5} className="plant"/>
        </section>
      </aside>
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
    <p>共 {materialCount} 组素材，按 {dailyCount} 天轮换推荐。也可以直接搜索想说的话。</p>
    {choosing && <MaterialPicker close={() => setChoosing(false)} choose={(id, index) => start([id],index)}/>}
    <div className="pills">
      {['全部', '发声技巧', '朗读表达', '日常沟通'].map(label =>
        <button key={label} aria-pressed={group === label} onClick={() => setGroup(label)}>{label}</button>)}
    </div>
    <div className="library-grid">
      {Object.entries(exercises).filter(([,e]) => group === '全部' || group === e.group).map(([id,lesson]) =>
        <button key={id} className="card library-card" onClick={() => start([id])}>
          <div className="spread"><Art index={lesson.art}/><Time minutes={lesson.minutes}/></div>
          <h2>{lesson.name}</h2>
          <p>{lesson.intro}</p>
          <div className="spread"><span>{lesson.materials.length} 组素材</span><span className="link inline">开始练习<ChevronRight size={16}/></span></div>
        </button>
      )}
    </div>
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

export function PlanEditor({ close, plan, save }: Close & { plan: string[]; save: (plan: string[]) => void }) {
  const [selected, set] = useState(plan)
  return <Modal title="调整计划" close={close}>
    <p>按勾选顺序安排每天的练习，至少保留一项。时长仅供参考。</p>
    <div className="options">
      {Object.entries(exercises).map(([id, ex]) => {
        const pos = selected.indexOf(id)
        return <button key={id} aria-pressed={pos !== -1} onClick={() => set(pos === -1 ? [...selected, id] : selected.filter(s => s !== id))}>
          <Art index={ex.art}/>{ex.name}<Time minutes={ex.minutes}/><span className="order">{pos !== -1 && pos + 1}</span>
        </button>
      })}
    </div>
    <div className="actions">
      <button className="text-button" onClick={() => set(defaultPlan)}>恢复默认</button>
      <button className="primary" disabled={!selected.length} onClick={() => save(selected)}>保存计划 · {planLength(selected)} 分钟</button>
    </div>
  </Modal>
}

export function Guide({ close }: Close) {
  return <Modal title="练习指南" close={close} wide>
    <div className="guide">
      <p>慢慢说为有长期口吃经历的成年人提供自主练习。目标是更自在地表达想法，允许停顿、重复或卡住。它不能诊断、替代言语治疗或保证消除口吃。</p>
      <h3>第一次，可以这样开始</h3>
      <ol>
        <li><b>挑一件想说的事。</b>比如在咖啡店点一杯自己喜欢的饮品。只想练对话，也可以直接从练习库开始。</li>
        <li><b>从短词组读到一整段。</b>先试试两三个字一组，再试五六个字、七八个字，最后去掉斜线。想停就停，可以一直用喜欢的长度。</li>
        <li><b>带到生活中。</b>先独自排练，再和信任的人试一试。准备好后，在真实场景中说出你想说的那句话。</li>
        <li><b>听听自己的感受。</b>可以记下“我说出了想要的口味”。隔几天回看，选择对你有用的练习。休息和缩短练习都可以。</li>
      </ol>
      <h3>渐进练习</h3>
      <p>从首页选择阶段。可以先用古文试着停顿，再看图或用关键词表达。对话中随时调整每组长度，逐渐收起提示。准备好后，再挑个日常小任务。阶段不设考核，随时可以重练。</p>
      <h3>每天练什么</h3>
      <p>按本机日期每天推荐一个生活场景，五项练习围绕它展开，{dailyCount} 天后循环。当天可以重复，也可以点「下一组」。在练习库里点「查找素材」可以按主题筛选或搜索，如“快递”“面试”。</p>
      <p>时间、地点、业务和号码都是模拟内容。可以换成家乡的说法，或编个名字、号码来练习，不必输入个人信息。</p>
      <h3>录音和回听</h3>
      <p>每步可以单独录音、回听或重录。返回上一步可听该步录音。只有主动选作对比并保存记录才会保留一段，导出的文字不含音频。练习时长从进入该项到结束计算，暂停和回顾时间不计入。</p>
      <h3>练习情景对话</h3>
      <p>选一个话题，先说自己的想法，想找灵感时点「给点思路」。{window.ManmanAudio ? '点「语音回答」，说完主动停止，检查并修改本机转写的文字。' : '可以直接打字或使用输入法的语音功能。'}{window.ManmanChat && '点「启用本机 AI 追问」下载模型。模型在手机上生成回复，可能重复或答错。'}对话内容不会写进练习记录。</p>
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
    <div className="preference spread">
      <div>显示练习计时<p>隐藏后仍会记录实际练习时间</p></div>
      <button role="switch" aria-label="显示练习计时" aria-checked={value.showTimer} onClick={() => change({ ...value,showTimer: !value.showTimer })}><span/></button>
    </div>
    <label className="preference spread">分句朗读 · 每组长度
      <select aria-label="每组长度" value={value.rhythm} onChange={e => change({ ...value, rhythm:Number(e.target.value) })}>
        <option value={-1}>跟随步骤</option>
        {rhythms.map((r,i)=><option key={i} value={i}>{r}</option>)}
      </select>
    </label>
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
      <p>{window.ManmanAndroid ? '计划和练习记录仅保存在本机应用内。卸载或清除应用数据可能导致记录丢失，建议定期导出。' : '计划和练习记录仅保存在当前浏览器，使用同一浏览器的人可能看到。清除网站数据、切换设备或使用无痕窗口可能导致记录丢失。'}</p>
      <p>仅在你点击录音时请求麦克风权限。录音默认临时保留。手动选作对比并保存的录音只在本机保存，删除对应记录可一并删除。</p>
      {window.ManmanChat && <p>语音识别和对话在手机上运行。下载模型会连接 Hugging Face，检查更新会连接 GitHub。</p>}
      <button className="text-button delete" disabled={!hasRecords} onClick={() => setConfirming(true)}><Trash2 size={16}/>清空练习记录</button>
    </div>
    <div className="actions"><button className="primary" onClick={close}>完成</button></div>
  </Modal>
}
