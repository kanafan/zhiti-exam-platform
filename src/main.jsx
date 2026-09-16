import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen,
  LayoutDashboard,
  Library,
  FolderOpen,
  Upload,
  History,
  CircleX,
  Star,
  Shield,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Check,
  Plus,
  Search,
  X,
  LogOut,
  Menu,
  Clock,
  Layers,
  Target,
  Flame,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Save,
  Download,
  RotateCcw,
  Send,
  GraduationCap,
  ListChecks,
  Sparkles,
  BookMarked,
} from 'lucide-react';
import './styles.css';

let csrf = null;
async function api(url, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`/api${url}`, {
    ...options,
    headers: {
      ...(options.body && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...options.headers,
    },
    body: options.body && !isForm ? JSON.stringify(options.body) : options.body,
  });
  const data = await response.json().catch(() => ({ error: '服务器响应异常' }));
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data;
}
const go = (route) => {
  location.hash = route;
  window.scrollTo(0, 0);
};
const date = (value) =>
  value
    ? new Date(value).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const typeLabel = (type) => (type === 'single_choice' ? '单选题' : '判断题');
const statusLabel = (bank) =>
  bank.visibility === 'public'
    ? '公共题库'
    : bank.review === 'pending'
      ? '公开审核中'
      : bank.status === 'ready'
        ? '私有题库'
        : '待校对';
function useData(url, dependencies = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setState((s) => ({ ...s, loading: true }));
    if (!url) {
      setState({ data: null, error: null, loading: false });
      return;
    }
    api(url)
      .then((data) => active && setState({ data, error: null, loading: false }))
      .catch((error) => active && setState({ data: null, error: error.message, loading: false }));
    return () => {
      active = false;
    };
  }, [url, version, ...dependencies]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}
function Spinner({ text = '正在加载…' }) {
  return (
    <div className="loading">
      <Loader2 className="spin" size={23} />
      {text}
    </div>
  );
}
function Empty({ icon: Icon = BookOpen, title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={28} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
function ErrorBox({ message }) {
  return (
    <div role="alert" className="notice danger">
      <AlertTriangle size={18} />
      <span>{message}</span>
    </div>
  );
}
function Tag({ children, color = '' }) {
  return <span className={`tag ${color}`}>{children}</span>;
}
function Modal({ title, children, onClose, className = '' }) {
  const dialog = useRef();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    dialog.current.showModal();
    const el = dialog.current;
    const cancel = (e) => {
      e.preventDefault();
      closeRef.current();
    };
    el.addEventListener('cancel', cancel);
    return () => el.removeEventListener('cancel', cancel);
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <h2>{title}</h2>
        <button className="icon-button" aria-label="关闭" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Auth({ onClose, onSuccess, registrationOpen }) {
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      const result = await api(`/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        body: Object.fromEntries(form),
      });
      csrf = result.csrf;
      onSuccess(result.user);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={register ? '开启你的进步之旅' : '欢迎回到知题'} onClose={onClose}>
      <p className="muted">登录后，题库、练习进度与错题都会为你保留。</p>
      <form onSubmit={submit} className="form-stack">
        <label>
          用户名
          <input
            name="username"
            required
            minLength={2}
            maxLength={32}
            autoComplete="username"
            autoFocus
            placeholder="请输入用户名"
          />
        </label>
        <label>
          密码
          <input
            name="password"
            type="password"
            required
            minLength={register ? 10 : 1}
            maxLength={128}
            autoComplete={register ? 'new-password' : 'current-password'}
            placeholder={register ? '至少10位字符' : '请输入密码'}
          />
        </label>
        {error && <ErrorBox message={error} />}
        <button className="button primary full" disabled={busy}>
          {busy ? '请稍候…' : register ? '注册账号' : '登录'}
        </button>
      </form>
      {registrationOpen && (
        <p className="center muted">
          {register ? '已有账号？' : '还没有账号？'}{' '}
          <button
            className="text-button"
            onClick={() => {
              setRegister(!register);
              setError('');
            }}
          >
            {register ? '去登录' : '立即注册'}
          </button>
        </p>
      )}
    </Modal>
  );
}
const navItems = [
  { path: '/', label: '学习概览', icon: LayoutDashboard },
  { path: '/banks', label: '题库广场', icon: Library },
  { path: '/mine', label: '我的题库', icon: FolderOpen },
  { path: '/upload', label: '导入题库', icon: Upload },
  { path: '/history', label: '练习记录', icon: History },
  { path: '/wrong', label: '错题本', icon: CircleX },
  { path: '/favorites', label: '收藏夹', icon: Star },
];
const durationText = (seconds) =>
  seconds == null
    ? '未采集'
    : `${Math.floor(seconds / 3600)}小时${Math.floor((seconds % 3600) / 60)}分${Math.floor(seconds % 60)}秒`;
const orderOptions = (
  <>
    <option value="random">混合乱序（默认）</option>
    <option value="grouped">按题型分别乱序（先单选后判断）</option>
    <option value="original">原题顺序</option>
  </>
);
function UsageTracker({ user }) {
  useEffect(() => {
    if (!user) return;
    let lastInteraction = Date.now(),
      lastState = false,
      pending = false;
    const beat = async (forceInactive = false) => {
      if (pending && !forceInactive) return;
      const active =
        !forceInactive &&
        document.visibilityState === 'visible' &&
        Date.now() - lastInteraction < 120000;
      pending = true;
      lastState = active;
      try {
        await api('/usage/heartbeat', {
          method: 'POST',
          keepalive: true,
          body: {
            active,
            attemptId: location.hash.match(/^#\/attempt\/([^/]+)$/)?.[1] || null,
          },
        });
      } catch {
        /* A lost connection is not counted as continuous usage. */
      } finally {
        pending = false;
      }
    };
    const interact = () => {
      lastInteraction = Date.now();
      if (!lastState) void beat();
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') lastInteraction = Date.now();
      void beat();
    };
    const leave = () => void beat(true);
    const routeChange = () => void beat();
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, interact, { passive: true }));
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    window.addEventListener('hashchange', routeChange);
    const timer = setInterval(() => void beat(), 15000);
    void beat();
    return () => {
      clearInterval(timer);
      events.forEach((event) => window.removeEventListener(event, interact));
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('hashchange', routeChange);
    };
  }, [user?.id]);
  return null;
}
function DeleteBank({ bank, onDeleted, notify }) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/banks/${bank.id}`, { method: 'DELETE' });
      setConfirm(false);
      onDeleted();
      notify('题库已删除，已有学习记录保留');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="text-button danger-text" onClick={() => setConfirm(true)}>
        删除题库
      </button>
      {confirm && (
        <Modal title="删除题库" onClose={() => !busy && setConfirm(false)}>
          <p>确定删除「{bank.title}」？删除后不能再从题库中开始新的练习。</p>
          <p className="muted">
            已有成绩、正在进行的练习、错题和收藏仍然保留。此操作没有自助恢复入口。
          </p>
          <div className="button-row">
            <button className="button" disabled={busy} onClick={() => setConfirm(false)}>
              取消
            </button>
            <button className="button primary" disabled={busy} onClick={remove}>
              {busy ? '正在删除…' : '确认删除'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function AdminUserRecords({ userId, onClose }) {
  const [page, setPage] = useState(1),
    [selected, setSelected] = useState(null);
  const records = useData(`/admin/users/${userId}/attempts?page=${page}`);
  const detail = useData(selected ? `/admin/users/${userId}/attempts/${selected}` : null);
  return (
    <Modal
      title={`${records.data?.user.username || '用户'}的刷题记录`}
      onClose={onClose}
      className="records-modal"
    >
      {records.error ? (
        <ErrorBox message={records.error} />
      ) : records.loading ? (
        <Spinner />
      ) : (
        <>
          <p>
            累计使用时长：<strong>{durationText(records.data.total_seconds)}</strong> · 共{' '}
            {records.data.total} 次练习
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {['题库', '状态 / 得分', '已答 / 题量', '有效刷题时长', '开始时间', '详情'].map(
                    (t) => (
                      <th key={t}>{t}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {records.data.items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.title}
                      <small>{a.mode === 'exam' ? '模拟考试' : '练习'}</small>
                    </td>
                    <td>{a.status === 'submitted' ? `${a.score} / ${a.total}` : '进行中'}</td>
                    <td>
                      {a.answered} / {a.count}
                    </td>
                    <td>{durationText(a.active_seconds)}</td>
                    <td>{date(a.started_at)}</td>
                    <td>
                      <button className="text-button" onClick={() => setSelected(a.id)}>
                        查看作答
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!records.data.total && <p className="muted">暂无刷题记录</p>}
          <div className="button-row">
            <button
              className="button small"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              上一页
            </button>
            <span>第 {page} 页</span>
            <button
              className="button small"
              disabled={page * 50 >= records.data.total}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </button>
          </div>
        </>
      )}
      {selected && (
        <section className="form-stack">
          <h3>作答详情</h3>
          {detail.error ? (
            <ErrorBox message={detail.error} />
          ) : !detail.data || detail.loading ? (
            <Spinner />
          ) : (
            <>
              <p className="muted">只读查看。进行中的练习不展示标准答案。</p>
              {detail.data.questions.map((q, i) => (
                <div key={q.key}>
                  <strong>
                    {i + 1}. {q.stem}
                  </strong>
                  {Object.entries(q.options).map(([key, value]) => (
                    <p className="tiny" key={key}>
                      {key}、{value}
                    </p>
                  ))}
                  <p>
                    用户作答：{detail.data.answers[q.key] || '未答'}
                    {detail.data.status === 'submitted' && (
                      <>
                        {' '}
                        · 标准答案：{q.answer} ·{' '}
                        {detail.data.answers[q.key] === q.answer ? '正确' : '错误 / 未答'}
                      </>
                    )}
                  </p>
                </div>
              ))}
            </>
          )}
        </section>
      )}
    </Modal>
  );
}
function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || '/');
  const [user, setUser] = useState(null),
    [ready, setReady] = useState(false),
    [auth, setAuth] = useState(false),
    [registrationOpen, setRegistrationOpen] = useState(true),
    [menu, setMenu] = useState(false),
    [toast, setToast] = useState('');
  useEffect(() => {
    const change = () => {
      setRoute(location.hash.slice(1) || '/');
      setMenu(false);
    };
    window.addEventListener('hashchange', change);
    api('/me')
      .then((data) => {
        csrf = data.csrf;
        setUser(data.user);
        setRegistrationOpen(data.registrationOpen);
      })
      .catch((e) => setToast(e.message))
      .finally(() => setReady(true));
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const notify = (message) => setToast(message);
  const requireUser = (fn) => {
    if (!user) setAuth(true);
    else fn();
  };
  const common = { user, notify, requireUser };
  const pageName =
    navItems.find((n) => n.path === route)?.label ||
    (route.startsWith('/edit/')
      ? '预览与校对'
      : route.startsWith('/attempt/')
        ? '答题与成绩'
        : route.startsWith('/bank/')
          ? '题库详情'
          : '管理后台');
  const gated = !user && !['/', '/banks'].includes(route) && !route.startsWith('/bank/');
  let content;
  if (!ready) content = <Spinner />;
  else if (gated)
    content = (
      <Empty
        icon={GraduationCap}
        title="登录，继续你的学习"
        text="个人题库、答题记录和收藏将安全地保存在你的账号下。"
        action={
          <button className="button primary" onClick={() => setAuth(true)}>
            登录 / 注册 <ArrowRight size={16} />
          </button>
        }
      />
    );
  else if (route === '/') content = <Dashboard {...common} />;
  else if (route === '/banks' || route === '/mine')
    content = <Banks key={`${route}-${user?.id}`} mine={route === '/mine'} {...common} />;
  else if (route === '/upload') content = <UploadPage {...common} />;
  else if (route.startsWith('/edit/'))
    content = <Editor key={route} id={route.split('/')[2]} {...common} />;
  else if (route.startsWith('/bank/'))
    content = <BankDetail key={route} id={route.split('/')[2]} {...common} />;
  else if (route.startsWith('/attempt/'))
    content = <Attempt key={route} id={route.split('/')[2]} {...common} />;
  else if (route === '/history') content = <HistoryPage {...common} />;
  else if (route === '/wrong' || route === '/favorites')
    content = (
      <ReviewPage key={route} kind={route === '/wrong' ? 'wrong' : 'favorite'} {...common} />
    );
  else if (route === '/admin') content = <Admin {...common} />;
  else
    content = (
      <Empty
        title="页面不存在"
        text="回到学习概览，继续练习。"
        action={
          <button className="button" onClick={() => go('/')}>
            回到首页
          </button>
        }
      />
    );
  return (
    <>
      <UsageTracker user={user} />
      <div className={`app-shell ${menu ? 'menu-open' : ''}`}>
        <aside className="sidebar">
          <a className="brand" href="#/">
            <span className="brand-symbol">
              <BookOpen size={24} />
            </span>
            <span>
              知题<span className="brand-en">ZHITI</span>
            </span>
          </a>
          <div className="workspace-label">职业考试 · 学习空间</div>
          <nav aria-label="主导航">
            {navItems.map((n, i) => (
              <React.Fragment key={n.path}>
                {i === 4 && <div className="nav-label">我的学习</div>}
                <a
                  className={`nav-link ${route === n.path ? 'active' : ''}`}
                  href={`#${n.path}`}
                  aria-current={route === n.path ? 'page' : undefined}
                >
                  <n.icon size={19} />
                  <span>{n.label}</span>
                  {route === n.path && <span className="nav-dot" />}
                </a>
              </React.Fragment>
            ))}
            {user?.role === 'admin' && (
              <a className={`nav-link ${route === '/admin' ? 'active' : ''}`} href="#/admin">
                <Shield size={19} />
                管理后台
              </a>
            )}
          </nav>
          <div className="sidebar-note">
            <div className="tiny-emblem">
              <GraduationCap size={23} />
            </div>
            <strong>把每一次练习，变成进步。</strong>
            <p>从一道题开始，离目标更近一点。</p>
          </div>
          <div className="sidebar-footer">
            <span className="online-dot" /> 专注学习，稳步向前 <span>V1.1.2</span>
          </div>
        </aside>
        {menu && (
          <button className="sidebar-scrim" aria-label="关闭导航" onClick={() => setMenu(false)} />
        )}
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                aria-label="打开导航"
                onClick={() => setMenu(!menu)}
              >
                <Menu size={21} />
              </button>
              <span>学习空间</span>
              <ChevronRight size={14} />
              <strong>{pageName}</strong>
            </div>
            <div className="topbar-right">
              <span className="today">
                {new Date().toLocaleDateString('zh-CN', {
                  month: 'long',
                  day: 'numeric',
                  weekday: 'long',
                })}
              </span>
              {user ? (
                <>
                  <span className="avatar">{user.username.slice(0, 1).toUpperCase()}</span>
                  <span className="username">{user.username}</span>
                  <button
                    className="icon-button"
                    title="退出登录"
                    aria-label="退出登录"
                    onClick={async () => {
                      try {
                        await api('/auth/logout', { method: 'POST' });
                        csrf = null;
                        setUser(null);
                        go('/');
                      } catch (e) {
                        notify(e.message);
                      }
                    }}
                  >
                    <LogOut size={17} />
                  </button>
                </>
              ) : (
                <button className="button small" onClick={() => setAuth(true)}>
                  登录 / 注册
                </button>
              )}
            </div>
          </header>
          <main key={`${user?.id || 'guest'}`} className="main-content">
            {content}
          </main>
          <footer className="page-footer">
            知题 · 职业考试练习平台<span>每一份努力，都有迹可循</span>
          </footer>
        </div>
      </div>
      {auth && (
        <Auth
          onClose={() => setAuth(false)}
          onSuccess={setUser}
          registrationOpen={registrationOpen}
        />
      )}{' '}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
    </>
  );
}
function PageTitle({ eyebrow, title, subtitle, action }) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
function BankCard({ bank, selected, onSelect }) {
  return (
    <article className={`bank-card ${selected ? 'selected' : ''}`}>
      <div className="bank-card-top">
        <div className="bank-icon">
          <BookOpen size={23} />
        </div>
        <Tag color={bank.status === 'draft' ? 'amber' : 'green'}>{statusLabel(bank)}</Tag>
        {onSelect && (
          <input
            type="checkbox"
            className="bank-select"
            aria-label={`选择${bank.title}`}
            checked={selected}
            onChange={() => onSelect(bank.id)}
            disabled={bank.status !== 'ready'}
          />
        )}
      </div>
      <div className="bank-kicker">
        {bank.occupation} <span> / </span> {bank.level}
      </div>
      <h3>
        <a href={`#/bank/${bank.id}`}>{bank.title}</a>
      </h3>
      <p className="muted">
        {bank.subject}
        {bank.standard ? ` · ${bank.standard}版标准` : ''}
      </p>
      <div className="bank-meta">
        <span>
          <Layers size={14} />
          {bank.questionCount} 道题
        </span>
        <span>
          <Clock size={14} />
          {bank.duration} 分钟
        </span>
      </div>
      <div className="bank-card-bottom">
        <span>
          {bank.singleCount} 单选 · {bank.judgeCount} 判断
        </span>
        <button aria-label={`查看${bank.title}`} onClick={() => go(`/bank/${bank.id}`)}>
          <ArrowRight size={18} />
        </button>
      </div>
    </article>
  );
}
function Dashboard({ user, requireUser }) {
  const stats = useData(user ? '/stats' : null, [user?.id]),
    banks = useData('/banks'),
    history = useData(user ? '/attempts' : null, [user?.id]);
  const data = stats.data || { answered: 0, accuracy: 0, wrong: 0, studyDays: 0 };
  const active = history.data?.find((a) => a.status === 'active');
  return (
    <>
      <PageTitle
        eyebrow="YOUR LEARNING JOURNEY"
        title={user ? `${user.username}，今天也向前一步` : '今天，从一道题开始'}
        subtitle="有计划地练习，让每一点进步看得见。"
        action={
          <button className="button" onClick={() => requireUser(() => go('/upload'))}>
            <Upload size={17} />
            导入题库
          </button>
        }
      />
      <section className="welcome-banner">
        <div className="welcome-copy">
          <span className="banner-tag">
            <span /> 专注当下，积累实力
          </span>
          <h2>{active ? '上次的练习，等你继续。' : '练有所获，考有所成。'}</h2>
          <p>
            {active
              ? `${active.title} · 已完成 ${active.answered}/${active.count} 题`
              : '从专项练习到模拟考试，找到适合自己的学习节奏。'}
          </p>
          <button
            className="button banner-button"
            onClick={() => (active ? go(`/attempt/${active.id}`) : go('/banks'))}
          >
            {active ? '继续练习' : '开始刷题'}
            <ArrowRight size={17} />
          </button>
        </div>
        <div className="banner-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <span className="art-spark">✦</span>
          <div className="art-sheet">
            <div className="art-sheet-label">DAILY PRACTICE</div>
            <i />
            <i />
            <div className="art-check">
              <Check size={19} />
              <i />
            </div>
            <div className="art-check">
              <Check size={19} />
              <i />
            </div>
            <div className="art-check">
              <Check size={19} />
              <i />
            </div>
            <span className="art-stamp">
              <GraduationCap size={33} />
            </span>
          </div>
          <div className="art-book" />
          <div className="art-floating">
            <CheckCircle2 size={23} />
            <span>
              积少成多<b>每一题，都算数</b>
            </span>
          </div>
        </div>
      </section>
      <div className="stats-grid">
        {[
          {
            icon: BookOpen,
            label: '累计练习题数',
            value: data.answered,
            suffix: '题',
            color: 'green',
            text: '已交卷练习中的题目',
          },
          {
            icon: Target,
            label: '累计正确率',
            value: data.accuracy,
            suffix: '%',
            color: 'blue',
            text: '按答题数量统一统计',
          },
          {
            icon: BookMarked,
            label: '待巩固错题',
            value: data.wrong,
            suffix: '题',
            color: 'orange',
            text: '查漏补缺，让知识更牢固',
          },
          {
            icon: Flame,
            label: '累计学习天数',
            value: data.studyDays,
            suffix: '天',
            color: 'purple',
            text: '每一天的坚持都值得',
          },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <div className="stat-top">
              <span>{s.label}</span>
              <span className={`stat-icon ${s.color}`}>
                <s.icon size={19} />
              </span>
            </div>
            <div className="stat-number">
              {s.value}
              <small>{s.suffix}</small>
            </div>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
      <div className="dashboard-grid">
        <section>
          <div className="section-title">
            <h2>
              精选题库 <span>从你的职业目标出发</span>
            </h2>
            <a href="#/banks">
              查看全部 <ArrowRight size={15} />
            </a>
          </div>
          {banks.error ? (
            <ErrorBox message={banks.error} />
          ) : banks.loading ? (
            <Spinner />
          ) : banks.data?.length ? (
            <div className="bank-grid dashboard-banks">
              {banks.data.slice(0, 2).map((b) => (
                <BankCard key={b.id} bank={b} />
              ))}
            </div>
          ) : (
            <div className="panel">
              <Empty
                title="第一份题库，从这里开始"
                text="支持上传 Word 试卷与答案，校对后即可练习。"
                action={
                  <button
                    className="button primary"
                    onClick={() => requireUser(() => go('/upload'))}
                  >
                    导入我的题库 <Plus size={16} />
                  </button>
                }
              />
            </div>
          )}
          <div className="section-title recent-title">
            <h2>最近练习</h2>
            <a href="#/history">
              全部记录 <ArrowRight size={15} />
            </a>
          </div>
          <div className="panel">
            {history.data?.length ? (
              history.data.slice(0, 3).map((a) => (
                <button className="recent-row" key={a.id} onClick={() => go(`/attempt/${a.id}`)}>
                  <span className="recent-icon">
                    <FileText size={20} />
                  </span>
                  <span>
                    <strong>{a.title}</strong>
                    <small>
                      {date(a.started_at)} · {a.mode === 'exam' ? '模拟考试' : '练习模式'}
                    </small>
                  </span>
                  <span className="recent-result">
                    {a.status === 'active' ? (
                      <Tag color="amber">继续练习</Tag>
                    ) : (
                      <>
                        <b>{a.score}</b> / {a.total} 分
                      </>
                    )}
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))
            ) : (
              <div className="small-empty">还没有练习记录，完成第一次练习后会展示在这里。</div>
            )}
          </div>
        </section>
        <aside className="dashboard-aside">
          <div className="section-title">
            <h2>学习工具</h2>
          </div>
          <div className="panel quick-tools">
            {[
              {
                name: '错题巩固',
                text: '回顾薄弱知识，逐个攻克',
                icon: RotateCcw,
                href: '/wrong',
                color: 'orange',
              },
              {
                name: '我的收藏',
                text: '把值得再看的题目留下',
                icon: Star,
                href: '/favorites',
                color: 'purple',
              },
              {
                name: '导入 Word 题库',
                text: '上传、校对，建立专属题库',
                icon: Upload,
                href: '/upload',
                color: 'green',
              },
            ].map((t) => (
              <button key={t.name} onClick={() => requireUser(() => go(t.href))}>
                <span className={`tool-icon ${t.color}`}>
                  <t.icon size={21} />
                </span>
                <span>
                  <strong>{t.name}</strong>
                  <small>{t.text}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <div className="tip-card">
            <span className="eyebrow">
              <Sparkles size={15} /> 学习小贴士
            </span>
            <h3>
              做对一道题，
              <br />
              也理解一道题。
            </h3>
            <p>练习模式下，提交单题即可核对答案。把不确定的题目加入收藏，下次复习更有方向。</p>
            <div className="tip-line" />
            <span>保持节奏，持续进步</span>
          </div>
        </aside>
      </div>
    </>
  );
}
function Banks({ mine, user, requireUser, notify }) {
  const [available, setAvailable] = useState(false);
  const result = useData(`/banks${mine ? '?scope=mine' : available ? '?scope=available' : ''}`),
    [search, setSearch] = useState(''),
    [occupation, setOccupation] = useState('all'),
    [level, setLevel] = useState('all'),
    [subject, setSubject] = useState('all'),
    [selected, setSelected] = useState([]),
    [compose, setCompose] = useState(false);
  const banks = result.data || [];
  const filtered = banks.filter(
    (b) =>
      (!search || `${b.title}${b.occupation}${b.subject}`.includes(search)) &&
      (occupation === 'all' || occupation === b.occupation) &&
      (level === 'all' || level === b.level) &&
      (subject === 'all' || subject === b.subject),
  );
  return (
    <>
      <PageTitle
        eyebrow={mine ? 'MY QUESTION BANKS' : 'QUESTION BANK LIBRARY'}
        title={mine ? '我的题库' : '题库广场'}
        subtitle={
          mine
            ? '管理专属题库，随时开始练习。上传的题库默认仅自己可见。'
            : '找到适合你的职业考试题库，练好每一个知识点。'
        }
        action={
          <button className="button primary" onClick={() => requireUser(() => go('/upload'))}>
            <Plus size={17} />
            导入题库
          </button>
        }
      />
      {!mine && user && (
        <div className="tabs">
          <button
            className={!available ? 'active' : ''}
            onClick={() => {
              setAvailable(false);
              setSelected([]);
            }}
          >
            公共题库
          </button>
          <button
            className={available ? 'active' : ''}
            onClick={() => {
              setAvailable(true);
              setSelected([]);
            }}
          >
            全部可用（含我的私有题库）
          </button>
        </div>
      )}
      <div className="filter-panel">
        <div className="search-input">
          <Search size={18} />
          <input
            aria-label="搜索题库"
            placeholder="搜索题库、职业或科目"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {[
          ['职业 / 考试', occupation, setOccupation, 'occupation'],
          ['等级', level, setLevel, 'level'],
          ['科目', subject, setSubject, 'subject'],
        ].map(([label, value, setter, field]) => (
          <label className="filter-label" key={field}>
            {label}
            <select value={value} onChange={(e) => setter(e.target.value)}>
              <option value="all">全部{label.split(' / ')[0]}</option>
              {[...new Set(banks.map((b) => b[field]))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="list-summary">
        <span>
          共 <strong>{filtered.length}</strong> 个题库
        </span>
        <span>
          <Layers size={15} /> 勾选同职业、同科目题库可组合练习
        </span>
      </div>
      {result.error ? (
        <ErrorBox message={result.error} />
      ) : result.loading ? (
        <Spinner />
      ) : filtered.length ? (
        <div className="bank-grid">
          {filtered.map((bank) => (
            <BankCard
              key={bank.id}
              bank={bank}
              selected={selected.includes(bank.id)}
              onSelect={(bankId) =>
                setSelected((s) =>
                  s.includes(bankId) ? s.filter((i) => i !== bankId) : [...s, bankId],
                )
              }
            />
          ))}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title={search ? '没有找到匹配的题库' : '这里还没有题库'}
            text={
              search ? '试试其他关键词或调整筛选条件。' : '导入 Word 文件，完成校对后即可开始练习。'
            }
            action={
              <button className="button" onClick={() => requireUser(() => go('/upload'))}>
                导入题库
              </button>
            }
          />
        </div>
      )}
      {selected.length > 0 && (
        <div className="selection-bar">
          <span>
            <CheckCircle2 size={19} />
            已选择 <strong>{selected.length}</strong> 个题库
          </span>
          <button className="text-button" onClick={() => setSelected([])}>
            清空
          </button>
          <button className="button primary" onClick={() => requireUser(() => setCompose(true))}>
            组合练习 <ArrowRight size={17} />
          </button>
        </div>
      )}
      {compose && (
        <Compose
          banks={banks.filter((b) => selected.includes(b.id))}
          onClose={() => setCompose(false)}
          notify={notify}
        />
      )}
    </>
  );
}
function Compose({ banks, onClose }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [loaded, setLoaded] = useState(false);
  const [config, setConfig] = useState({
    mode: 'practice',
    count: 20,
    duration: 120,
    type: 'all',
    order: 'random',
    deduplicate: true,
  });
  const cross = new Set(banks.map((b) => b.level)).size > 1;
  const update = (key, value) => setConfig((c) => ({ ...c, [key]: value }));
  useEffect(() => {
    let active = true;
    api('/preferences')
      .then((saved) => {
        if (active) {
          if (saved) setConfig(saved);
          setLoaded(true);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, []);
  async function close() {
    if (busy) return;
    if (
      loaded &&
      config.count >= 1 &&
      config.count <= 2000 &&
      config.duration >= 1 &&
      config.duration <= 480
    ) {
      setBusy(true);
      try {
        await api('/preferences', { method: 'PUT', body: config });
      } catch (e) {
        setError(e.message);
        setBusy(false);
        return;
      }
    }
    onClose();
  }
  async function start(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const allowCrossLevel = new FormData(e.currentTarget).get('allowCrossLevel') === 'on';
    try {
      await api('/preferences', { method: 'PUT', body: config });
      const result = await api('/attempts', {
        method: 'POST',
        body: { ...config, bankIds: banks.map((b) => b.id), allowCrossLevel },
      });
      onClose();
      go(`/attempt/${result.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="配置本次练习" onClose={close}>
      <p className="muted">
        已选 {banks.length} 个题库，共 {banks.reduce((s, b) => s + b.questionCount, 0)}{' '}
        道题。去重后不足设定题量时，使用全部可用题目。
      </p>
      {error && <ErrorBox message={error} />}
      {!loaded ? (
        <Spinner text="正在读取上次配置…" />
      ) : (
        <form onSubmit={start} className="form-stack">
          <div className="mode-selector">
            {[
              ['practice', '练习模式', '提交单题后查看答案'],
              ['exam', '模拟考试', '限时作答，交卷后评分'],
            ].map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                className={config.mode === value ? 'chosen' : ''}
                onClick={() => update('mode', value)}
              >
                <strong>{label}</strong>
                <small>{hint}</small>
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label>
              题目数量
              <input
                type="number"
                name="count"
                min="1"
                max="2000"
                required
                value={config.count}
                onChange={(e) => update('count', Number(e.target.value))}
              />
            </label>
            <label>
              题型
              <select
                name="type"
                value={config.type}
                onChange={(e) => update('type', e.target.value)}
              >
                <option value="all">全部题型</option>
                <option value="single_choice">单选题</option>
                <option value="true_false">判断题</option>
              </select>
            </label>
            <label>
              题目顺序
              <select
                name="order"
                value={config.order}
                onChange={(e) => update('order', e.target.value)}
              >
                {orderOptions}
              </select>
            </label>
            {config.mode === 'exam' && (
              <label>
                考试时长（分钟）
                <input
                  type="number"
                  name="duration"
                  min="1"
                  max="480"
                  required
                  value={config.duration}
                  onChange={(e) => update('duration', Number(e.target.value))}
                />
              </label>
            )}
          </div>
          <p className="muted tiny">
            保留原题分值。开始练习或关闭窗口时保存配置，下次登录也会沿用；题库范围以本次选择为准。
          </p>
          <label className="check-label">
            <input
              type="checkbox"
              name="deduplicate"
              checked={config.deduplicate}
              onChange={(e) => update('deduplicate', e.target.checked)}
            />
            去除题干、选项及答案完全相同的重复题
          </label>
          {cross && (
            <label className="check-label notice">
              <input type="checkbox" name="allowCrossLevel" required />
              我确认跨等级组合练习
            </label>
          )}
          <button className="button primary full" disabled={busy}>
            {busy ? '正在保存并组题…' : '开始练习'}
            <ArrowRight size={17} />
          </button>
        </form>
      )}
    </Modal>
  );
}
function BankDetail({ id, user, requireUser, notify }) {
  const { data: bank, loading, error, reload } = useData(`/banks/${id}`),
    [compose, setCompose] = useState(false),
    [order, setOrder] = useState('random'),
    [busy, setBusy] = useState(false);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} />;
  const owner = user && (user.id === bank.owner_id || user.role === 'admin');
  async function original(mode = 'exam') {
    setBusy(true);
    try {
      const r = await api('/attempts', {
        method: 'POST',
        body: { bankIds: [id], original: true, mode, order },
      });
      go(`/attempt/${r.id}`);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="back-link" onClick={() => go(owner ? '/mine' : '/banks')}>
        <ArrowLeft size={16} />
        返回题库
      </button>
      <div className="bank-detail-hero">
        <div className="bank-icon large">
          <BookOpen size={34} />
        </div>
        <div>
          <div className="tag-row">
            <Tag color="green">{bank.occupation}</Tag>
            <Tag>{bank.level}</Tag>
            <Tag color={bank.status === 'draft' ? 'amber' : ''}>{statusLabel(bank)}</Tag>
          </div>
          <h1>{bank.title}</h1>
          <p className="muted">
            {bank.subject} · 由 {bank.owner_name} 上传 · 更新于 {date(bank.updated_at)}
          </p>
        </div>
      </div>
      <div className="detail-stats">
        <div>
          <strong>{bank.questionCount}</strong>
          <span>题目总数</span>
        </div>
        <div>
          <strong>{bank.totalPoints}</strong>
          <span>原卷满分</span>
        </div>
        <div>
          <strong>
            {bank.duration}
            <small> 分钟</small>
          </strong>
          <span>原卷时长</span>
        </div>
        <div>
          <strong>{bank.standard || '未填写'}</strong>
          <span>标准版本 · 非考试年份</span>
        </div>
      </div>
      {bank.warningCount > 0 && (
        <div className="notice">
          <AlertTriangle size={20} />
          <span>
            原文保留了 {bank.warningCount} 项校对提示。结构匹配不代表原题答案的知识正确性已审核。
          </span>
        </div>
      )}
      {bank.review_note && <div className="notice">管理员反馈：{bank.review_note}</div>}
      <div className="two-columns">
        <section className="panel padded">
          <h2>选择你的练习方式</h2>
          <div className="form-stack">
            <label>
              整卷题目顺序
              <select
                aria-label="整卷题目顺序"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              >
                {orderOptions}
              </select>
            </label>
          </div>
          <div className="practice-option">
            <span className="tool-icon green">
              <BookOpen size={24} />
            </span>
            <div>
              <h3>整卷刷题</h3>
              <p>完整练习全部题目，默认乱序，提交单题后查看答案。</p>
            </div>
            <button
              className="button primary"
              disabled={bank.status !== 'ready' || busy}
              onClick={() => requireUser(() => original('practice'))}
            >
              开始整卷刷题
            </button>
          </div>
          <div className="practice-option">
            <span className="tool-icon green">
              <ListChecks size={24} />
            </span>
            <div>
              <h3>自由组题</h3>
              <p>自选题量、题型和顺序，保留原题分值。</p>
            </div>
            <button
              className="button primary"
              disabled={bank.status !== 'ready'}
              onClick={() => requireUser(() => setCompose(true))}
            >
              开始练习
              <ArrowRight size={16} />
            </button>
          </div>
          <div className="practice-option">
            <span className="tool-icon blue">
              <Clock size={24} />
            </span>
            <div>
              <h3>原卷模拟考试</h3>
              <p>
                完整 {bank.questionCount} 题 · 满分 {bank.totalPoints} 分 · 限时 {bank.duration}{' '}
                分钟
              </p>
            </div>
            <button
              className="button"
              disabled={bank.status !== 'ready' || busy}
              onClick={() => requireUser(() => original('exam'))}
            >
              进入考试
            </button>
          </div>
          {bank.status !== 'ready' && (
            <div className="notice">此题库尚未确认入库，完成校对后才可评分练习。</div>
          )}
        </section>
        <aside className="panel padded">
          <h2>题库信息</h2>
          <dl className="info-list">
            <dt>单选题</dt>
            <dd>{bank.singleCount} 题</dd>
            <dt>判断题</dt>
            <dd>{bank.judgeCount} 题</dd>
            <dt>题库版本</dt>
            <dd>v{bank.revision}</dd>
            <dt>来源</dt>
            <dd>{bank.source || '未填写'}</dd>
            <dt>试题解析</dt>
            <dd>以原文件提供内容为准</dd>
          </dl>
          {owner && (
            <div className="form-stack">
              <button className="button" onClick={() => go(`/edit/${id}`)}>
                <FileText size={16} />
                校对 / 编辑题库
              </button>
              <DeleteBank bank={bank} notify={notify} onDeleted={() => go('/mine')} />
              {bank.status === 'ready' &&
                bank.visibility !== 'public' &&
                bank.review !== 'pending' && (
                  <button
                    className="button"
                    onClick={async () => {
                      try {
                        await api(`/banks/${id}/request-public`, { method: 'POST' });
                        notify('已提交公开申请，等待管理员审核');
                        reload();
                      } catch (e) {
                        notify(e.message);
                      }
                    }}
                  >
                    <Send size={16} />
                    申请公开
                  </button>
                )}
            </div>
          )}
        </aside>
      </div>
      {compose && <Compose banks={[bank]} onClose={() => setCompose(false)} />}
    </>
  );
}
function UploadPage({ notify }) {
  const categories = useData('/categories'),
    [paired, setPaired] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [jobId, setJobId] = useState(null),
    [job, setJob] = useState(null),
    [paperName, setPaperName] = useState(''),
    [answerName, setAnswerName] = useState('');
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer;
    const poll = async () => {
      try {
        const data = await api(`/imports/${jobId}`);
        if (!active) return;
        setJob(data);
        if (data.status === 'completed') {
          notify(`解析完成，已识别 ${data.answer_count} 个答案，请开始校对`);
          go(`/edit/${data.bank_id}`);
        } else if (data.status === 'failed') {
          setError(data.error);
          setBusy(false);
        } else timer = setTimeout(poll, 1000);
      } catch (e) {
        if (active) {
          setError(e.message);
          setBusy(false);
        }
      }
    };
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobId]);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const form = new FormData(e.currentTarget);
      for (const name of ['paper', 'answers']) {
        const f = form.get(name);
        if (f?.size > 10 * 1024 * 1024) throw new Error('单个文件不能超过10MB');
      }
      const r = await api('/imports', { method: 'POST', body: form });
      setJobId(r.id);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="BUILD YOUR OWN LIBRARY"
        title="导入题库"
        subtitle="让 Word 试卷成为你的专属练习题库。原文件会保留，方便随时复核。"
      />
      <div className="steps">
        <span className="current">
          <b>1</b>上传文件
        </span>
        <i />
        <span>
          <b>2</b>预览与校对
        </span>
        <i />
        <span>
          <b>3</b>确认入库
        </span>
      </div>
      <form onSubmit={submit}>
        <div className="two-columns upload-columns">
          <section className="panel padded">
            <h2>题库基本信息</h2>
            <div className="form-grid">
              <label>
                题库名称
                <input
                  name="title"
                  required
                  maxLength={120}
                  placeholder="例如：中式面点师高级理论知识试卷1"
                />
              </label>
              <label>
                职业 / 等级 / 科目
                <select name="categoryId" required defaultValue="">
                  <option value="" disabled>
                    请选择题库分类
                  </option>
                  {categories.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.occupation} / {c.level} / {c.subject}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {categories.error && <ErrorBox message={categories.error} />}
            <h2 className="spaced-heading">上传 Word 文件</h2>
            <div className="tabs">
              <button
                type="button"
                className={paired ? 'active' : ''}
                onClick={() => setPaired(true)}
              >
                试卷与答案分开
              </button>
              <button
                type="button"
                className={!paired ? 'active' : ''}
                onClick={() => setPaired(false)}
              >
                题目答案在同一文件
              </button>
            </div>
            <div className={`upload-zones ${paired ? '' : 'single'}`}>
              <label className="upload-zone">
                <span className="upload-icon">
                  <FileText size={28} />
                </span>
                <strong>{paperName || (paired ? '上传试卷正文' : '上传含答案的试卷')}</strong>
                <span>点击选择，或拖拽文件到这里</span>
                <small>.doc / .docx · 单个文件 ≤ 10MB</small>
                <input
                  name="paper"
                  type="file"
                  accept=".doc,.docx"
                  required
                  onChange={(e) => setPaperName(e.target.files[0]?.name || '')}
                />
              </label>
              {paired && (
                <label className="upload-zone">
                  <span className="upload-icon answer">
                    <ListChecks size={28} />
                  </span>
                  <strong>{answerName || '上传参考答案'}</strong>
                  <span>按题型与题号自动匹配</span>
                  <small>.doc / .docx · 单个文件 ≤ 10MB</small>
                  <input
                    name="answers"
                    type="file"
                    accept=".doc,.docx"
                    required
                    onChange={(e) => setAnswerName(e.target.files[0]?.name || '')}
                  />
                </label>
              )}
            </div>
            {!paired && (
              <p className="muted">
                同文件模式支持题目后标注「答案：A」或「答案：√」，以及可选的「解析：…」。
              </p>
            )}
            {error && <ErrorBox message={error} />}
            <div className="form-footer">
              <span>
                <Shield size={15} />
                上传后默认私有
              </span>
              <button className="button primary" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="spin" size={17} />
                    {job?.status === 'running' ? '正在解析…' : '正在上传 / 排队…'}
                  </>
                ) : (
                  <>
                    开始解析 <ArrowRight size={17} />
                  </>
                )}
              </button>
            </div>
          </section>
          <aside>
            <div className="panel padded">
              <h3>导入前，请留意</h3>
              <ul className="import-notes">
                <li>
                  <CheckCircle2 size={18} />
                  <span>
                    支持旧版 <b>.doc</b> 和 <b>.docx</b>，无需在服务器安装 Word。
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={18} />
                  <span>
                    当前支持<b>单选题、判断题</b>。不同题型可以分别从第1题编号。
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={18} />
                  <span>识别结果需要预览校对。缺失答案、重复题号等问题修正后才能入库。</span>
                </li>
                <li>
                  <AlertTriangle size={18} />
                  <span>复杂表格、图片和公式暂需补充样本验证，请逐题核对。</span>
                </li>
              </ul>
            </div>
            <div className="tip-card compact">
              <h3>原文有疑点？先保存草稿。</h3>
              <p>重复选项和异常符号会被标记。软件不会擅自修改原题，也不会生成没有依据的解析。</p>
            </div>
          </aside>
        </div>
      </form>
    </>
  );
}
function Editor({ id, notify }) {
  const resource = useData(`/banks/${id}/edit`),
    [bank, setBank] = useState(null),
    [index, setIndex] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [onlyIssues, setOnlyIssues] = useState(false),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (resource.data) setBank(resource.data);
  }, [resource.data]);
  useEffect(() => {
    const leave = (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);
  if (resource.loading || !bank)
    return resource.error ? <ErrorBox message={resource.error} /> : <Spinner />;
  const q = bank.questions[index],
    issues = bank.issues || [];
  const update = (changes) => {
    setBank((b) => ({ ...b, ...changes }));
    setDirty(true);
  };
  const updateQ = (changes) =>
    update({
      questions: bank.questions.map((item, i) => (i === index ? { ...item, ...changes } : item)),
      acknowledgements: bank.acknowledgements.filter((a) => !a.startsWith(`${q.id}:`)),
    });
  async function save(publish) {
    setBusy(true);
    setError('');
    try {
      await api(`/banks/${id}`, { method: 'PUT', body: { ...bank, publish } });
      setDirty(false);
      notify(publish ? '已确认入库，题库仅你自己可见' : '草稿已保存，校验结果已更新');
      if (publish) go(`/bank/${id}`);
      else resource.reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const visibleQuestions = bank.questions
    .map((q, index) => ({ q, index }))
    .filter(({ q }) => !onlyIssues || issues.some((i) => i.questionId === q.id));
  return (
    <>
      <PageTitle
        eyebrow="REVIEW BEFORE PRACTICE"
        title="预览与校对"
        subtitle="逐题核对题干、选项与答案。保存草稿会重新校验，确认入库后即可练习。"
        action={
          <div className="button-row">
            <button className="button" disabled={busy} onClick={() => save(false)}>
              <Save size={16} />
              保存草稿{dirty ? ' *' : ''}
            </button>
            <button className="button primary" disabled={busy} onClick={() => save(true)}>
              <Check size={17} />
              确认入库
            </button>
          </div>
        }
      />
      {error && <ErrorBox message={error} />}
      <div className="panel padded editor-meta">
        <div className="form-grid">
          <label>
            题库名称
            <input value={bank.title} onChange={(e) => update({ title: e.target.value })} />
          </label>
          <label>
            考试时长（分钟）
            <input
              type="number"
              min="1"
              max="480"
              value={bank.duration}
              onChange={(e) => update({ duration: Number(e.target.value) })}
            />
          </label>
          <label>
            标准版本（不是考试年份）
            <input
              value={bank.standard || ''}
              onChange={(e) => update({ standard: e.target.value })}
              placeholder="未填写"
            />
          </label>
          <label>
            来源
            <input
              value={bank.source || ''}
              onChange={(e) => update({ source: e.target.value })}
              placeholder="未填写"
            />
          </label>
        </div>
        <div className="editor-overview">
          <Tag color="green">共 {bank.questions.length} 题</Tag>
          <Tag>单选 {bank.questions.filter((q) => q.type === 'single_choice').length}</Tag>
          <Tag>判断 {bank.questions.filter((q) => q.type === 'true_false').length}</Tag>
          <Tag>有答案 {bank.questions.filter((q) => q.answer).length}</Tag>
          <Tag>
            满分 {Math.round(bank.questions.reduce((s, q) => s + (q.points || 0), 0) * 100) / 100}
          </Tag>
          <span className="source-links">
            {bank.files.map((f) => (
              <a key={f.index} href={`/api/banks/${id}/files/${f.index}`}>
                <Download size={14} />
                {f.name}
              </a>
            ))}
          </span>
        </div>
      </div>
      <div className="editor-layout">
        <aside className="panel padded">
          <div className="section-title">
            <h3>题目导航</h3>
            <label className="check-label">
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
              />
              仅问题题
            </label>
          </div>
          <div className="number-grid scroll-numbers">
            {visibleQuestions.map(({ q, index: i }) => (
              <button
                key={q.id}
                className={`${i === index ? 'current' : ''} ${issues.some((issue) => issue.questionId === q.id) ? 'flagged' : ''}`}
                onClick={() => setIndex(i)}
                title={`${typeLabel(q.type)} 第${q.number}题`}
              >
                {q.number}
              </button>
            ))}
          </div>
          <p className="muted tiny">黄色标记为上次校验发现的疑点。</p>
        </aside>
        <section className="panel padded">
          {q ? (
            <>
              <div className="question-heading">
                <h2>第 {q.number} 题</h2>
                <Tag>{typeLabel(q.type)}</Tag>
                <span className="muted">
                  {index + 1} / {bank.questions.length}
                </span>
              </div>
              <div className="form-grid three">
                <label>
                  题号
                  <input
                    type="number"
                    value={q.number}
                    onChange={(e) => updateQ({ number: Number(e.target.value) })}
                  />
                </label>
                <label>
                  题型
                  <select
                    value={q.type}
                    onChange={(e) =>
                      updateQ({
                        type: e.target.value,
                        options:
                          e.target.value === 'single_choice' ? { A: '', B: '', C: '', D: '' } : {},
                        answer: '',
                      })
                    }
                  >
                    <option value="single_choice">单选题</option>
                    <option value="true_false">判断题</option>
                    {!['single_choice', 'true_false'].includes(q.type) && (
                      <option value={q.type}>不支持题型</option>
                    )}
                  </select>
                </label>
                <label>
                  分值
                  <input
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    value={q.points}
                    onChange={(e) => updateQ({ points: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label className="standalone-label">
                题干
                <textarea
                  rows={4}
                  value={q.stem}
                  onChange={(e) => updateQ({ stem: e.target.value })}
                />
              </label>
              {q.type === 'single_choice' && (
                <div className="form-stack">
                  {[...'ABCD'].map((o) => (
                    <label className="option-edit" key={o}>
                      <span>{o}</span>
                      <input
                        aria-label={`${o}选项`}
                        value={q.options[o] || ''}
                        onChange={(e) =>
                          updateQ({ options: { ...q.options, [o]: e.target.value } })
                        }
                      />
                    </label>
                  ))}
                </div>
              )}
              <div className="form-grid spaced">
                <label>
                  标准答案
                  <select
                    value={q.answer || ''}
                    onChange={(e) => updateQ({ answer: e.target.value })}
                  >
                    <option value="">未匹配，请选择</option>
                    {(q.type === 'single_choice' ? [...'ABCD'] : ['√', '×']).map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                <label>
                  解析（可留空）
                  <textarea
                    value={q.explanation || ''}
                    placeholder="原文没有解析时请留空"
                    onChange={(e) => updateQ({ explanation: e.target.value || null })}
                  />
                </label>
              </div>
              {issues
                .filter((i) => i.questionId === q.id)
                .map((issue) => (
                  <div
                    className={`notice ${issue.severity === 'error' ? 'danger' : ''}`}
                    key={issue.id}
                  >
                    <AlertTriangle size={17} />
                    <div>
                      {issue.message}
                      {issue.severity === 'warning' && (
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={bank.acknowledgements.includes(issue.id)}
                            onChange={(e) =>
                              update({
                                acknowledgements: e.target.checked
                                  ? [...bank.acknowledgements, issue.id]
                                  : bank.acknowledgements.filter((a) => a !== issue.id),
                              })
                            }
                          />
                          我已复核，确认保留此处原文
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              <div className="question-footer">
                <button
                  className="button"
                  disabled={index === 0}
                  onClick={() => setIndex((i) => i - 1)}
                >
                  <ArrowLeft size={16} />
                  上一题
                </button>
                <button
                  className="button"
                  disabled={index === bank.questions.length - 1}
                  onClick={() => setIndex((i) => i + 1)}
                >
                  下一题
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          ) : (
            <Empty title="未识别到题目" text="请核对原文件是否符合支持的题目排版，并重新导入。" />
          )}
        </section>
      </div>
      <section className="panel padded spaced">
        <h2>
          校验问题清单 <Tag color="amber">{issues.length} 项</Tag>
        </h2>
        {issues.length ? (
          <div className="issue-list">
            {issues.map((issue) => (
              <button
                key={issue.id}
                onClick={() => {
                  const i = bank.questions.findIndex((q) => q.id === issue.questionId);
                  if (i >= 0) {
                    setIndex(i);
                    window.scrollTo({ top: 350, behavior: 'smooth' });
                  }
                }}
              >
                <Tag color={issue.severity === 'error' ? 'red' : 'amber'}>
                  {issue.severity === 'error' ? '需修正' : '待复核'}
                </Tag>
                <span>
                  {issue.number ? `第${issue.number}题 · ` : ''}
                  {issue.message}
                </span>
                {bank.acknowledgements.includes(issue.id) && <CheckCircle2 size={17} />}
              </button>
            ))}
          </div>
        ) : (
          <div className="notice success">
            <CheckCircle2 size={18} />
            结构校验通过；请继续核对题目及标准答案的内容正确性。
          </div>
        )}
        <p className="muted tiny">
          源文件层面的答案重复、答案冲突、孤立答案需修正文件后重新导入。普通题目问题可在上方编辑后保存重验。
        </p>
      </section>
    </>
  );
}
function Attempt({ id, notify }) {
  const resource = useData(`/attempts/${id}`),
    [attempt, setAttempt] = useState(null),
    [index, setIndex] = useState(0),
    [saving, setSaving] = useState(false),
    [saveText, setSaveText] = useState('进度已同步'),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [remaining, setRemaining] = useState(''),
    [error, setError] = useState(''),
    [onlyWrong, setOnlyWrong] = useState(false);
  const expiredRef = useRef(false);
  useEffect(() => {
    if (resource.data) {
      setAttempt(resource.data);
      const first = resource.data.questions.findIndex((q) => !resource.data.answers[q.key]);
      if (first >= 0 && resource.data.status === 'active') setIndex(first);
    }
  }, [resource.data]);
  useEffect(() => {
    if (!attempt?.expires_at || attempt.status !== 'active') return;
    const offset = Date.parse(attempt.serverNow) - Date.now();
    const tick = () => {
      const seconds = Math.max(
        0,
        Math.ceil((Date.parse(attempt.expires_at) - Date.now() - offset) / 1000),
      );
      setRemaining(
        `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
      );
      if (!seconds && !expiredRef.current) {
        expiredRef.current = true;
        api(`/attempts/${id}`)
          .then(setAttempt)
          .catch((e) => setError(e.message));
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [attempt?.expires_at, attempt?.status]);
  if (resource.loading || !attempt)
    return resource.error ? <ErrorBox message={resource.error} /> : <Spinner />;
  const finished = attempt.status === 'submitted',
    q = attempt.questions[index],
    answer = attempt.answers[q.key],
    feedback = finished
      ? { correct: answer === q.answer, answer: q.answer, explanation: q.explanation }
      : attempt.feedback[q.key];
  const answered = Object.keys(attempt.answers).length,
    total = attempt.questions.length;
  const shown = attempt.questions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => !finished || !onlyWrong || attempt.answers[q.key] !== q.answer);
  async function choose(value) {
    if (saving || finished || feedback) return;
    setSaving(true);
    setSaveText('正在保存…');
    setError('');
    try {
      await api(`/attempts/${id}/answers`, {
        method: 'PUT',
        body: { answers: { [q.key]: value } },
      });
      setAttempt((a) => ({ ...a, answers: { ...a.answers, [q.key]: value } }));
      setSaveText('进度已自动保存');
    } catch (e) {
      setError(e.message);
      setSaveText('本次选择未保存，请重试');
    } finally {
      setSaving(false);
    }
  }
  async function check() {
    setBusy(true);
    try {
      const feedback = await api(`/attempts/${id}/check`, { method: 'POST', body: { key: q.key } });
      setAttempt((a) => ({ ...a, feedback: { ...a.feedback, [q.key]: feedback } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    setBusy(true);
    try {
      const data = await api(`/attempts/${id}/submit`, { method: 'POST' });
      setAttempt(data);
      setConfirm(false);
      setIndex(0);
      window.scrollTo(0, 0);
      notify('交卷成功，成绩已保存');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function favorite() {
    try {
      await api(`/attempts/${id}/favorite`, {
        method: 'POST',
        body: { key: q.key, value: !q.favorite },
      });
      setAttempt((a) => ({
        ...a,
        questions: a.questions.map((item) =>
          item.key === q.key ? { ...item, favorite: !item.favorite } : item,
        ),
      }));
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <>
      <button className="back-link" onClick={() => go('/history')}>
        <ArrowLeft size={16} />
        {finished ? '返回练习记录' : '退出并保留进度'}
      </button>
      <PageTitle
        title={attempt.title}
        subtitle={`${attempt.mode === 'exam' ? '模拟考试' : '练习模式'} · ${finished ? `交卷于 ${date(attempt.submitted_at)}` : '作答自动保存，再次进入可继续'}`}
        action={<Tag color={finished ? 'green' : 'amber'}>{finished ? '已完成' : '进行中'}</Tag>}
      />
      {finished ? (
        <section className="result-banner">
          <div>
            <span>本次成绩</span>
            <strong>
              {attempt.score}
              <small> / {attempt.total} 分</small>
            </strong>
          </div>
          <div>
            <span>正确率</span>
            <b>{Math.round((attempt.correct / total) * 100)}%</b>
          </div>
          <div>
            <span>正确 / 总题数</span>
            <b>
              {attempt.correct} / {total}
            </b>
          </div>
          <div>
            <span>用时</span>
            <b>
              {Math.max(
                1,
                Math.round(
                  (Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 60000,
                ),
              )}{' '}
              分钟
            </b>
          </div>
          <button className="button" onClick={() => go('/wrong')}>
            <RotateCcw size={16} />
            复习错题
          </button>
        </section>
      ) : (
        <div className="attempt-progress">
          <div>
            <strong>{answered}</strong> / {total} 已作答
          </div>
          <div className="progress-track">
            <span style={{ width: `${(answered / total) * 100}%` }} />
          </div>
          <span className="save-status">
            {saving ? <Loader2 className="spin" size={15} /> : <CheckCircle2 size={15} />}{' '}
            {saveText}
          </span>
          {attempt.expires_at && (
            <strong className="timer">
              <Clock size={18} />
              {remaining}
            </strong>
          )}
        </div>
      )}
      {error && <ErrorBox message={error} />}
      <div className="attempt-layout">
        <section className="panel question-panel">
          <div className="question-heading">
            <Tag color="green">{typeLabel(q.type)}</Tag>
            <span className="muted">{q.points} 分</span>
            <button
              className={`text-button favorite-button ${q.favorite ? 'is-favorite' : ''}`}
              onClick={favorite}
            >
              <Star size={18} fill={q.favorite ? 'currentColor' : 'none'} />
              {q.favorite ? '已收藏' : '收藏题目'}
            </button>
          </div>
          <h2 className="question-stem">
            <span>{index + 1}.</span>
            {q.stem}
          </h2>
          <div className="answer-options" role="group" aria-label="作答选项">
            {(q.type === 'single_choice'
              ? Object.entries(q.options)
              : [
                  ['√', '正确'],
                  ['×', '错误'],
                ]
            ).map(([key, text]) => (
              <button
                key={key}
                className={`answer-option ${answer === key ? 'selected' : ''} ${feedback?.answer === key ? 'correct' : ''} ${feedback && answer === key && !feedback.correct ? 'incorrect' : ''}`}
                disabled={saving || finished || !!feedback}
                onClick={() => choose(key)}
                aria-pressed={answer === key}
              >
                <span className="option-letter">{key}</span>
                <span>{text}</span>
                {answer === key && <Check size={19} />}
              </button>
            ))}
          </div>
          {feedback && (
            <div className={`answer-feedback ${feedback.correct ? 'right' : 'wrong'}`}>
              <strong>
                {feedback.correct ? <CheckCircle2 size={19} /> : <CircleX size={19} />}{' '}
                {feedback.correct ? '回答正确' : !answer ? '本题未作答' : '这道题需要再巩固一下'}
              </strong>
              <p>
                正确答案：<b>{feedback.answer}</b>
                <span>你的答案：{answer || '未作答'}</span>
              </p>
              <div className="explanation">
                <b>试题解析</b>
                <p>{feedback.explanation || '原题未提供解析。'}</p>
              </div>
            </div>
          )}
          <div className="question-footer">
            <button
              className="button"
              disabled={index === 0 || saving}
              onClick={() => setIndex((i) => i - 1)}
            >
              <ArrowLeft size={16} />
              上一题
            </button>
            {!finished && attempt.mode === 'practice' && !feedback && (
              <button
                className="button primary"
                disabled={!answer || saving || busy}
                onClick={check}
              >
                提交本题
              </button>
            )}
            <button
              className="button"
              disabled={index === total - 1 || saving}
              onClick={() => setIndex((i) => i + 1)}
            >
              下一题
              <ArrowRight size={16} />
            </button>
          </div>
          <p className="question-source">
            来源：{q.bankTitle} · 原题第 {q.number} 题 · v{q.revision}
          </p>
        </section>
        <aside className="panel padded answer-sheet">
          <div className="section-title">
            <h3>答题卡</h3>
            <span className="muted">{total} 题</span>
          </div>
          {finished && (
            <label className="check-label">
              <input
                type="checkbox"
                checked={onlyWrong}
                onChange={(e) => setOnlyWrong(e.target.checked)}
              />
              仅显示错题
            </label>
          )}
          <div className="number-grid scroll-numbers">
            {shown.map(({ q, i }) => (
              <button
                key={q.key}
                className={`${index === i ? 'current' : ''} ${finished ? (attempt.answers[q.key] === q.answer ? 'answered' : 'wrong-number') : attempt.answers[q.key] ? 'answered' : ''}`}
                onClick={() => setIndex(i)}
                aria-label={`第${i + 1}题`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="sheet-legend">
            <span>
              <i className="legend-box answered" />
              {finished ? '正确' : '已答'}
            </span>
            <span>
              <i className={`legend-box ${finished ? 'wrong-number' : ''}`} />
              {finished ? '错误 / 未答' : '未答'}
            </span>
            <span>
              <i className="legend-box current" />
              当前
            </span>
          </div>
          {!finished && (
            <button
              className="button primary full"
              disabled={saving || busy}
              onClick={() => setConfirm(true)}
            >
              <Send size={16} />
              交卷并查看成绩
            </button>
          )}
          <p className="muted tiny">
            {finished
              ? '成绩依据交卷时保存的题目版本，后续题库修改不会影响本次记录。'
              : attempt.mode === 'exam'
                ? '考试结束后统一展示答案。到时将按已保存的作答自动交卷。'
                : '提交本题后可查看答案，已查看答案的题目将锁定，避免影响成绩。'}
          </p>
        </aside>
      </div>
      {confirm && (
        <Modal title="确认交卷" onClose={() => setConfirm(false)}>
          <p>
            已作答 <b>{answered}</b> / {total} 题。
            {answered < total
              ? `还有 ${total - answered} 题未作答，未答题计0分。`
              : '所有题目已完成。'}
          </p>
          <p className="muted">交卷后将保存成绩和题目记录，不能再更改本次作答。</p>
          <div className="modal-actions">
            <button className="button" onClick={() => setConfirm(false)}>
              继续检查
            </button>
            <button className="button primary" disabled={busy} onClick={submit}>
              {busy ? '正在交卷…' : '确认交卷'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function HistoryPage() {
  const usage = useData('/usage');
  useEffect(() => {
    const timer = setInterval(usage.reload, 15000);
    return () => clearInterval(timer);
  }, []);
  const { data, loading, error } = useData('/attempts'),
    [filter, setFilter] = useState('all');
  const items = (data || []).filter((a) => filter === 'all' || a.status === filter);
  return (
    <>
      <PageTitle
        eyebrow="YOUR PRACTICE HISTORY"
        title="练习记录"
        subtitle="回看每一次努力，也随时接续未完成的练习。"
      />
      <section className="panel padded">
        <h2>累计使用时长：{durationText(usage.data?.total_seconds || 0)}</h2>
        <p className="muted tiny">
          仅统计登录后前台使用时间，切到后台或2分钟无操作时暂停；网络中断不补计。升级前未采集的时长不追溯。
        </p>
        {usage.error && <ErrorBox message={usage.error} />}
      </section>
      <div className="tabs">
        <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
          全部记录
        </button>
        <button className={filter === 'active' ? 'active' : ''} onClick={() => setFilter('active')}>
          进行中
        </button>
        <button
          className={filter === 'submitted' ? 'active' : ''}
          onClick={() => setFilter('submitted')}
        >
          已完成
        </button>
      </div>
      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <Spinner />
      ) : !items.length ? (
        <div className="panel">
          <Empty
            icon={History}
            title="还没有练习记录"
            text="完成一组题目，在这里见证自己的进步。"
            action={
              <button className="button primary" onClick={() => go('/banks')}>
                去刷题
                <ArrowRight size={16} />
              </button>
            }
          />
        </div>
      ) : (
        <div className="panel table-wrap">
          <table>
            <thead>
              <tr>
                <th>练习题库</th>
                <th>模式</th>
                <th>题量</th>
                <th>得分 / 满分</th>
                <th>正确率</th>
                <th>有效刷题时长</th>
                <th>开始时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.title}</strong>
                    <small>{a.status === 'active' ? `已答 ${a.answered} 题` : '已完成'}</small>
                  </td>
                  <td>{a.mode === 'exam' ? '模拟考试' : '练习'}</td>
                  <td>{a.count}</td>
                  <td>
                    {a.status === 'submitted' ? (
                      <>
                        <b className="score-text">{a.score}</b> / {a.total}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {a.status === 'submitted' ? `${Math.round((a.correct / a.count) * 100)}%` : '—'}
                  </td>
                  <td>{durationText(a.active_seconds)}</td>
                  <td>{date(a.started_at)}</td>
                  <td>
                    <button className="text-button" onClick={() => go(`/attempt/${a.id}`)}>
                      {a.status === 'active' ? '继续练习' : '查看详情'}
                      <ChevronRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted tiny">
        展示最近200次记录。不同题量的练习请比较正确率，原始分数不直接混合排名。
      </p>
    </>
  );
}
function ReviewPage({ kind, notify }) {
  const { data, loading, error, reload } = useData(`/reviews?kind=${kind}`),
    [search, setSearch] = useState(''),
    [showMastered, setShowMastered] = useState(false),
    [expanded, setExpanded] = useState(null),
    [busy, setBusy] = useState(false);
  const items = (data || []).filter(
    (r) =>
      (kind === 'favorite' || showMastered || !r.mastered) &&
      (!search || r.snapshot.stem.includes(search)),
  );
  async function update(key, values) {
    try {
      await api(`/reviews/${encodeURIComponent(key)}`, { method: 'PUT', body: values });
      reload();
    } catch (e) {
      notify(e.message);
    }
  }
  async function start(keys) {
    setBusy(true);
    try {
      const r = await api('/attempts', {
        method: 'POST',
        body: { reviewKeys: keys, reviewKind: kind, mode: 'practice' },
      });
      go(`/attempt/${r.id}`);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow={kind === 'favorite' ? 'SAVED FOR LATER' : 'LEARN FROM MISTAKES'}
        title={kind === 'favorite' ? '收藏夹' : '错题本'}
        subtitle={
          kind === 'favorite'
            ? '值得多看一遍的题目，都在这里。'
            : '把每一次错题，变成下一次的得分点。'
        }
        action={
          <button
            className="button primary"
            disabled={!items.length || busy}
            onClick={() => start(items.slice(0, 2000).map((r) => r.question_key))}
          >
            <RotateCcw size={17} />
            {kind === 'favorite' ? '重练收藏题' : '开始错题巩固'}
          </button>
        }
      />
      <div className="filter-panel">
        <div className="search-input">
          <Search size={18} />
          <input
            aria-label="搜索题目"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索题干关键词"
          />
        </div>
        {kind === 'wrong' && (
          <label className="check-label">
            <input
              type="checkbox"
              checked={showMastered}
              onChange={(e) => setShowMastered(e.target.checked)}
            />
            包含已掌握题目
          </label>
        )}
        <span className="muted">共 {items.length} 题</span>
      </div>
      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <Spinner />
      ) : !items.length ? (
        <div className="panel">
          <Empty
            icon={kind === 'favorite' ? Star : CheckCircle2}
            title={kind === 'favorite' ? '还没有收藏题目' : '目前没有待巩固的错题'}
            text={
              kind === 'favorite'
                ? '答题时点击收藏，把重点题目留下来。'
                : '完成练习后，答错或未答的题目会自动收录。'
            }
            action={
              <button className="button" onClick={() => go('/banks')}>
                去练习
              </button>
            }
          />
        </div>
      ) : (
        <div className="review-list">
          {items.map((r, i) => (
            <article className="panel padded" key={r.question_key}>
              <div className="question-heading">
                <Tag color="green">{typeLabel(r.snapshot.type)}</Tag>
                <span className="muted tiny">
                  原题第 {r.snapshot.number} 题 · v{r.snapshot.revision}
                </span>
                {r.mastered === 1 && <Tag>已掌握</Tag>}
                <span className="review-date">{date(r.updated_at)}</span>
              </div>
              <h3 className="review-stem">
                {i + 1}. {r.snapshot.stem}
              </h3>
              <p className="muted tiny">{r.snapshot.bankTitle}</p>
              {expanded === r.question_key && (
                <div className="review-answer">
                  {Object.entries(r.snapshot.options).map(([k, v]) => (
                    <p key={k}>
                      {k}、{v}
                    </p>
                  ))}
                  <strong>
                    标准答案：{r.snapshot.answer || '本题仍在进行中的练习中，交卷后可查看'}
                  </strong>
                  <p>{r.snapshot.explanation || '原题未提供解析。'}</p>
                </div>
              )}
              <div className="review-actions">
                <button
                  className="text-button"
                  onClick={() => setExpanded(expanded === r.question_key ? null : r.question_key)}
                >
                  {expanded === r.question_key ? '收起答案' : '查看答案'}
                </button>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => start([r.question_key])}
                >
                  重练本题
                </button>
                {kind === 'wrong' ? (
                  <button
                    className="button small"
                    onClick={() => update(r.question_key, { mastered: !r.mastered })}
                  >
                    <Check size={15} />
                    {r.mastered ? '标为未掌握' : '标记已掌握'}
                  </button>
                ) : (
                  <button
                    className="button small"
                    onClick={() => update(r.question_key, { favorite: false })}
                  >
                    <Star size={15} />
                    取消收藏
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function Admin({ user, notify }) {
  const { data, error, loading, reload } = useData(user?.role === 'admin' ? '/admin' : null),
    [tab, setTab] = useState('banks'),
    [recordsUser, setRecordsUser] = useState(null),
    [review, setReview] = useState(null),
    [busy, setBusy] = useState(false);
  if (user?.role !== 'admin') return <ErrorBox message="此页面仅限管理员访问" />;
  async function addCategory(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/categories', {
        method: 'POST',
        body: Object.fromEntries(new FormData(e.currentTarget)),
      });
      e.target.reset();
      notify('分类已创建，上传时即可选择');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/banks/${review.bank.id}/review`, {
        method: 'POST',
        body: { action: review.action, note: new FormData(e.currentTarget).get('note') },
      });
      setReview(null);
      reload();
      notify('审核结果已保存');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="ADMINISTRATION"
        title="管理后台"
        subtitle="管理公共分类、审核公开题库，查看用户使用时长、刷题记录及导入任务。"
      />
      <div className="tabs">
        {[
          ['banks', '题库管理'],
          ['categories', '公共分类'],
          ['users', '用户列表'],
          ['jobs', '导入任务'],
          ['audit', '操作日志'],
        ].map(([k, label]) => (
          <button className={tab === k ? 'active' : ''} key={k} onClick={() => setTab(k)}>
            {label}
            {k === 'banks' && !!data?.banks.filter((b) => b.review === 'pending').length && (
              <Tag color="amber">{data.banks.filter((b) => b.review === 'pending').length}</Tag>
            )}
          </button>
        ))}
      </div>
      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <Spinner />
      ) : tab === 'categories' ? (
        <section className="panel padded">
          <h2>新增公共分类</h2>
          <p className="muted">按职业 / 考试、等级、科目建立分类，供所有用户上传时选择。</p>
          <form onSubmit={addCategory} className="form-stack">
            <div className="form-grid three">
              <label>
                职业 / 考试
                <input name="occupation" required maxLength="100" placeholder="例如：中式烹调师" />
              </label>
              <label>
                等级
                <input name="level" required maxLength="100" placeholder="例如：高级" />
              </label>
              <label>
                科目
                <input name="subject" required maxLength="100" placeholder="例如：理论知识" />
              </label>
            </div>
            <button className="button primary fit" disabled={busy}>
              <Plus size={16} />
              新增分类
            </button>
          </form>
        </section>
      ) : (
        <div className="panel table-wrap">
          <table>
            <thead>
              <tr>
                {(tab === 'banks'
                  ? ['题库名称', '上传者', '状态', '操作']
                  : tab === 'users'
                    ? ['用户名', '角色', '累计使用时长', '练习次数', '注册时间', '操作']
                    : tab === 'jobs'
                      ? ['用户', '状态', '答案数 / 错误信息', '时间']
                      : ['操作人', '操作', '对象', '时间']
                ).map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.[tab].map((row) => (
                <tr key={row.id}>
                  {tab === 'banks' ? (
                    <>
                      <td>
                        <strong>{row.title}</strong>
                        <small>
                          {row.questionCount}题 · {row.occupation} / {row.level}
                        </small>
                      </td>
                      <td>{row.owner_name}</td>
                      <td>
                        <Tag color={row.review === 'pending' ? 'amber' : 'green'}>
                          {statusLabel(row)}
                        </Tag>
                      </td>
                      <td>
                        <div className="button-row">
                          <DeleteBank bank={row} notify={notify} onDeleted={reload} />
                          <button className="text-button" onClick={() => go(`/edit/${row.id}`)}>
                            查看校对
                          </button>
                          {row.review === 'pending' && (
                            <>
                              <button
                                className="text-button"
                                onClick={() => setReview({ bank: row, action: 'approve' })}
                              >
                                通过
                              </button>
                              <button
                                className="text-button danger-text"
                                onClick={() => setReview({ bank: row, action: 'reject' })}
                              >
                                驳回
                              </button>
                            </>
                          )}
                          {row.visibility === 'public' && (
                            <button
                              className="text-button danger-text"
                              onClick={() => setReview({ bank: row, action: 'unpublish' })}
                            >
                              取消公开
                            </button>
                          )}
                        </div>
                      </td>
                    </>
                  ) : tab === 'users' ? (
                    <>
                      <td>{row.username}</td>
                      <td>{row.role === 'admin' ? '管理员' : '普通用户'}</td>
                      <td>{durationText(row.tracking_since ? row.total_seconds : null)}</td>
                      <td>{row.attempt_count}</td>
                      <td>{date(row.created_at)}</td>
                      <td>
                        <button className="text-button" onClick={() => setRecordsUser(row.id)}>
                          刷题记录
                        </button>
                      </td>
                    </>
                  ) : tab === 'jobs' ? (
                    <>
                      <td>{row.username}</td>
                      <td>
                        {
                          {
                            completed: '完成',
                            running: '解析中',
                            queued: '排队中',
                            failed: '失败',
                          }[row.status]
                        }
                      </td>
                      <td>{row.error || `${row.answer_count} 个答案`}</td>
                      <td>{date(row.created_at)}</td>
                    </>
                  ) : (
                    <>
                      <td>{row.username}</td>
                      <td>{row.action}</td>
                      <td className="tiny">{row.target}</td>
                      <td>{date(row.created_at)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.[tab].length && <div className="small-empty">暂无记录</div>}
        </div>
      )}
      {recordsUser && (
        <AdminUserRecords
          userId={recordsUser}
          onClose={() => {
            setRecordsUser(null);
            reload();
          }}
        />
      )}
      {review && (
        <Modal
          title={
            review.action === 'approve'
              ? '审核通过并公开'
              : review.action === 'reject'
                ? '驳回公开申请'
                : '取消题库公开'
          }
          onClose={() => setReview(null)}
        >
          <form onSubmit={decide} className="form-stack">
            <p>{review.bank.title}</p>
            <p className="muted">
              {review.action === 'approve'
                ? '请先核对题目内容及公开使用权限。通过后所有用户都能看到并练习这份题库。'
                : '题库将保持私有，已有练习记录不会受到影响。'}
            </p>
            <label>
              审核说明
              <textarea
                name="note"
                rows={3}
                maxLength={500}
                required={review.action === 'reject'}
              />
            </label>
            <button className="button primary" disabled={busy}>
              确认{review.action === 'approve' ? '公开' : '保存'}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
class ErrorBoundary extends React.Component {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="fatal-error">
        <h1>页面遇到了问题</h1>
        <p>已经保存的作答不会丢失，请刷新后继续。</p>
        <button className="button primary" onClick={() => location.reload()}>
          刷新页面
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
