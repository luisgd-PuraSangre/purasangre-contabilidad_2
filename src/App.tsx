import { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';

// ── SUPABASE CONFIG ────────────────────────────────────────────────────────────
const SB_URL = 'https://evywlotszsllnztkizmy.supabase.co';
const SB_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2eXdsb3RzenNsbG56dGtpem15Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxNjc1NjcsImV4cCI6MjA5Mzc0MzU2N30.SLJUOAaLfljI3NQzDlTfdm2Dfi5-Us9Xj4yAMDHNQR8';

const sb = async (path, opts = {}) => {
  const token = window.__sbToken || null;
  const res = await fetch(`${SB_URL}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      apikey: SB_KEY,
      Authorization: `Bearer ${token || SB_KEY}`,
      Prefer: 'return=representation',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.message || err.error_description || `HTTP ${res.status}`
    );
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
};

// Auth
const auth = {
  login: (email, pw) =>
    sb('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password: pw }),
    }),
  logout: () => sb('/auth/v1/logout', { method: 'POST' }),
  getUser: () => sb('/auth/v1/user'),
};

// DB helpers
const db = {
  getInvoices: () => sb('/rest/v1/invoices?order=date.desc&select=*'),
  createInvoice: (inv) =>
    sb('/rest/v1/invoices', { method: 'POST', body: JSON.stringify(inv) }),
  updateInvoice: (id, inv) =>
    sb(`/rest/v1/invoices?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify(inv),
    }),
  deleteInvoice: (id) =>
    sb(`/rest/v1/invoices?id=eq.${id}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    }),
  log: (entry) =>
    sb('/rest/v1/activity_log', {
      method: 'POST',
      body: JSON.stringify(entry),
    }).catch(() => {}),
};

// ── COMPANY ────────────────────────────────────────────────────────────────────
const COMPANY = {
  name: 'PuraSangre V.O.F.',
  kvk: '99714817',
  btw: 'NL869102722B01',
  rsin: '869102722',
  address: 'De Schans 16 28, 8231KH Lelystad',
  email: 'purasangre.gourmet@gmail.com',
  phone: '0613957169',
  partners: ['Luis Garbayo De Dios', 'Manuel Angel Gil Infante'],
  activity: 'Import, export en detailhandel in voedingsmiddelen en dranken',
};

const USER_MAP = {
  'luisgd@purasangre.nl': { name: 'Luis Garbayo De Dios', short: 'Luis' },
  'manuelg@purasangre.nl': {
    name: 'Manuel Angel Gil Infante',
    short: 'Manuel',
  },
};

const BTW_RATES = [
  { label: '0% — Intracomunitario / exportación', value: 0 },
  { label: '9% — Reducido (alimentos)', value: 9 },
  { label: '21% — General', value: 21 },
];
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const YEARS = [2026, 2027, 2028];

function quarterMonths(q) {
  return { Q1: [1, 2, 3], Q2: [4, 5, 6], Q3: [7, 8, 9], Q4: [10, 11, 12] }[q];
}
function quarterLabel(q) {
  return {
    Q1: 'Enero–Marzo',
    Q2: 'Abril–Junio',
    Q3: 'Julio–Septiembre',
    Q4: 'Octubre–Diciembre',
  }[q];
}
function fmt(n) {
  return (parseFloat(n) || 0).toLocaleString('nl-NL', {
    style: 'currency',
    currency: 'EUR',
  });
}
function sanitize(s) {
  return String(s || '').replace(
    /[<>"'`&]/g,
    (c) =>
      ({
        ['<']: '&lt;',
        ['>']: '&gt;',
        ['"']: '&quot;',
        ["'"]: '&#x27;',
        '`': '&#x60;',
        '&': '&amp;',
      }[c])
  );
}
function round2(n) {
  return Math.round((parseFloat(n) || 0) * 100) / 100;
}

function emptyInvoice() {
  return {
    type: 'compra',
    date: new Date().toISOString().slice(0, 10),
    number: '',
    supplier: '',
    description: '',
    base_amount: '',
    btw_rate: 21,
    btw_amount: '',
    total_amount: '',
    country: 'NL',
    notes: '',
  };
}

function getQuarterInvoices(invoices, year, q) {
  const months = quarterMonths(q);
  return invoices.filter((i) => {
    const d = new Date(i.date);
    return d.getFullYear() === year && months.includes(d.getMonth() + 1);
  });
}

function findDuplicate(invoices, inv) {
  return invoices.find(
    (i) =>
      i.id !== inv.id &&
      i.number &&
      inv.number &&
      i.number.trim().toLowerCase() ===
        String(inv.number).trim().toLowerCase() &&
      i.supplier.trim().toLowerCase() ===
        String(inv.supplier).trim().toLowerCase()
  );
}

// ── BACKUP ─────────────────────────────────────────────────────────────────────
function exportBackup(invoices) {
  try {
    const blob = new Blob(
      [
        JSON.stringify(
          { version: 2, exportedAt: new Date().toISOString(), invoices },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PuraSangre_backup_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

// ── CHARTS ─────────────────────────────────────────────────────────────────────
function monthlyData(invoices, q, year) {
  const months = quarterMonths(q);
  const names = [
    '',
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  return months.map((m) => {
    const mInv = invoices.filter((i) => {
      const d = new Date(i.date);
      return d.getFullYear() === year && d.getMonth() + 1 === m;
    });
    const v = mInv.filter((i) => i.type === 'venta'),
      c = mInv.filter((i) => i.type === 'compra');
    const sB = (a) =>
      a.reduce((s, i) => s + (parseFloat(i.base_amount) || 0), 0);
    const sT = (a) =>
      a.reduce((s, i) => s + (parseFloat(i.btw_amount) || 0), 0);
    const bc = sT(v),
      bp = sT(c);
    return {
      mes: names[m],
      Ingresos: round2(sB(v)),
      Gastos: round2(sB(c)),
      'BTW cobrado': round2(bc),
      'BTW pagado': round2(bp),
      'Saldo BTW': round2(bc - bp),
    };
  });
}

function exportExcel(invoices, q, year) {
  const headers = [
    'Fecha',
    'Tipo',
    'Nº Factura',
    'Proveedor/Cliente',
    'Descripción',
    'País',
    'Base (€)',
    'BTW %',
    'BTW (€)',
    'Total (€)',
    'Notas',
    'Creado por',
  ];
  const rows = invoices.map((i) => [
    i.date,
    i.type === 'venta' ? 'Venta' : 'Compra',
    i.number || '',
    i.supplier,
    i.description,
    i.country,
    parseFloat(i.base_amount) || 0,
    i.btw_rate,
    parseFloat(i.btw_amount) || 0,
    parseFloat(i.total_amount) || 0,
    i.notes || '',
    i.created_by || '',
  ]);
  const v = invoices.filter((i) => i.type === 'venta'),
    c = invoices.filter((i) => i.type === 'compra');
  const sB = (a) => a.reduce((s, i) => s + (parseFloat(i.base_amount) || 0), 0);
  const sT = (a) => a.reduce((s, i) => s + (parseFloat(i.btw_amount) || 0), 0);
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    `"PuraSangre V.O.F. — Facturas ${q} ${year}"`,
    `"BTW: ${COMPANY.btw}"`,
    `""`,
    headers.map(esc).join(','),
    ...rows.map((r) => r.map(esc).join(',')),
    '',
    'Resumen',
    `"Ingresos base",,,,,,${round2(sB(v))},,${round2(sT(v))},${round2(
      v.reduce((s, i) => s + (parseFloat(i.total_amount) || 0), 0)
    )}`,
    `"Gastos base",,,,,,${round2(sB(c))},,${round2(sT(c))},${round2(
      c.reduce((s, i) => s + (parseFloat(i.total_amount) || 0), 0)
    )}`,
    `"BTW neto",,,,,,,,,${round2(sT(v) - sT(c))}`,
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PuraSangre_${q}_${year}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── LOGIN ──────────────────────────────────────────────────────────────────────
function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const attempts = useRef(0);
  const [locked, setLocked] = useState(false);

  const handleLogin = async () => {
    if (locked) return;
    if (!email.trim() || !pw.trim()) {
      setErr('Introduce email y contraseña.');
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const data = await auth.login(email.trim().toLowerCase(), pw);
      window.__sbToken = data.access_token;
      const info = USER_MAP[email.trim().toLowerCase()] || {
        name: email,
        short: email.split('@')[0],
      };
      attempts.current = 0;
      onLogin({
        email: email.trim().toLowerCase(),
        ...info,
        id: data.user?.id,
      });
    } catch (e) {
      attempts.current++;
      if (attempts.current >= 5) {
        setLocked(true);
        setErr('Demasiados intentos. Espera 15 minutos.');
      } else setErr('Email o contraseña incorrectos.');
      setPw('');
    }
    setLoading(false);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg,#1e3a5f,#2d5282,#1a365d)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui,sans-serif',
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 16,
          padding: '40px 36px',
          width: 360,
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div
            style={{
              width: 60,
              height: 60,
              background: '#1e3a5f',
              borderRadius: 12,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 32,
              marginBottom: 12,
            }}
          >
            🐴
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              color: '#1e3a5f',
            }}
          >
            PuraSangre
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}>
            Contabilidad BTW — Acceso privado
          </p>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label
            style={{
              fontSize: 12,
              color: '#6b7280',
              display: 'block',
              marginBottom: 6,
              fontWeight: 500,
            }}
          >
            Email
          </label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
            type="email"
            autoComplete="email"
            disabled={loading || locked}
            placeholder="luis@purasangre.nl"
            style={{
              width: '100%',
              border: '1px solid #d1d5db',
              borderRadius: 8,
              padding: '10px 12px',
              fontSize: 14,
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div style={{ marginBottom: 8 }}>
          <label
            style={{
              fontSize: 12,
              color: '#6b7280',
              display: 'block',
              marginBottom: 6,
              fontWeight: 500,
            }}
          >
            Contraseña
          </label>
          <div style={{ position: 'relative' }}>
            <input
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              disabled={loading || locked}
              style={{
                width: '100%',
                border: '1px solid #d1d5db',
                borderRadius: 8,
                padding: '10px 36px 10px 12px',
                fontSize: 14,
                boxSizing: 'border-box',
              }}
            />
            <button
              onClick={() => setShowPw((p) => !p)}
              tabIndex={-1}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: 16,
                color: '#9ca3af',
              }}
            >
              {showPw ? '🙈' : '👁️'}
            </button>
          </div>
        </div>
        {err && (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #fca5a5',
              borderRadius: 8,
              padding: '10px 12px',
              marginBottom: 12,
              fontSize: 13,
              color: '#991b1b',
            }}
          >
            🔒 {err}
          </div>
        )}
        <button
          onClick={handleLogin}
          disabled={loading || locked}
          style={{
            width: '100%',
            background: locked ? '#9ca3af' : '#1e3a5f',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '12px',
            fontSize: 14,
            fontWeight: 600,
            cursor: locked ? 'not-allowed' : 'pointer',
            marginTop: 8,
          }}
        >
          {loading ? 'Verificando...' : locked ? 'Bloqueado' : 'Entrar'}
        </button>
        <div
          style={{
            marginTop: 20,
            padding: '12px 14px',
            background: '#f0f9ff',
            borderRadius: 8,
            fontSize: 11,
            color: '#0369a1',
            lineHeight: 1.6,
          }}
        >
          🛡️ Acceso restringido a socios de PuraSangre V.O.F.
          <br />
          Autenticación segura via Supabase · Datos cifrados en la nube
        </div>
      </div>
    </div>
  );
}

// ── COMPONENTS ─────────────────────────────────────────────────────────────────
function Toast({ toast }) {
  if (!toast) return null;
  const colors = {
    ok: ['#f0fdf4', '#86efac', '#166534'],
    err: ['#fef2f2', '#fca5a5', '#991b1b'],
    warn: ['#fffbeb', '#fcd34d', '#92400e'],
  };
  const [bg, border, color] = colors[toast.type] || colors.ok;
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 300,
        background: bg,
        border: `1px solid ${border}`,
        color,
        borderRadius: 10,
        padding: '12px 18px',
        fontSize: 13,
        fontWeight: 500,
        boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
        maxWidth: 320,
      }}
    >
      {toast.type === 'err' ? '⚠️' : toast.type === 'warn' ? '⚡' : '✅'}{' '}
      {toast.msg}
    </div>
  );
}

function BTWSummary({ invoices }) {
  const v = invoices.filter((i) => i.type === 'venta'),
    c = invoices.filter((i) => i.type === 'compra');
  const sB = (a) =>
    a.reduce((s, i) => s + round2(parseFloat(i.base_amount) || 0), 0);
  const sT = (a) =>
    a.reduce((s, i) => s + round2(parseFloat(i.btw_amount) || 0), 0);
  const bc = sT(v),
    bp = sT(c),
    ap = round2(bc - bp);
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr 1fr',
        gap: 12,
        marginBottom: 20,
      }}
    >
      {[
        {
          label: 'Ingresos brutos',
          val: fmt(sB(v)),
          sub: `BTW cobrado: ${fmt(bc)}`,
          color: '#1a7f4b',
        },
        {
          label: 'Gastos brutos',
          val: fmt(sB(c)),
          sub: `BTW pagado: ${fmt(bp)}`,
          color: '#b45309',
        },
        {
          label: ap >= 0 ? 'BTW a pagar' : 'BTW a recuperar',
          val: fmt(Math.abs(ap)),
          sub: ap >= 0 ? 'Deuda Belastingdienst' : 'A tu favor',
          color: ap >= 0 ? '#c0392b' : '#1a7f4b',
        },
      ].map((c2) => (
        <div
          key={c2.label}
          style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: 10,
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>
            {c2.label}
          </div>
          <div style={{ fontSize: 22, fontWeight: 600, color: c2.color }}>
            {c2.val}
          </div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
            {c2.sub}
          </div>
        </div>
      ))}
    </div>
  );
}

function InvoiceForm({ initial, onSave, onClose, loading }) {
  const [inv, setInv] = useState(initial);
  const set = (k, v) =>
    setInv((prev) => {
      const n = { ...prev, [k]: v };
      if (k === 'base_amount' || k === 'btw_rate') {
        const base = parseFloat(k === 'base_amount' ? v : n.base_amount) || 0;
        const rate = parseFloat(k === 'btw_rate' ? v : n.btw_rate) || 0;
        n.btw_amount = round2((base * rate) / 100);
        n.total_amount = round2(base + n.btw_amount);
      }
      if (k === 'btw_amount') {
        n.total_amount = round2(
          (parseFloat(n.base_amount) || 0) + (parseFloat(v) || 0)
        );
      }
      return n;
    });
  const inp = (label, key, type = 'text') => (
    <div style={{ marginBottom: 12 }}>
      <label
        style={{
          fontSize: 12,
          color: '#6b7280',
          display: 'block',
          marginBottom: 4,
        }}
      >
        {label}
      </label>
      <input
        type={type}
        value={inv[key] || ''}
        onChange={(e) => set(key, e.target.value)}
        style={{
          width: '100%',
          border: '1px solid #d1d5db',
          borderRadius: 6,
          padding: '7px 10px',
          fontSize: 13,
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.4)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: 28,
          width: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            {inv.id ? 'Editar factura' : 'Nueva factura'}
          </h3>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 20,
              cursor: 'pointer',
              color: '#6b7280',
            }}
          >
            ×
          </button>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label
            style={{
              fontSize: 12,
              color: '#6b7280',
              display: 'block',
              marginBottom: 4,
            }}
          >
            Tipo
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            {['compra', 'venta'].map((t) => (
              <button
                key={t}
                onClick={() => set('type', t)}
                style={{
                  flex: 1,
                  padding: '8px',
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: inv.type === t ? '#3b82f6' : '#d1d5db',
                  background: inv.type === t ? '#eff6ff' : '#fff',
                  fontWeight: inv.type === t ? 500 : 400,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {t === 'compra' ? '🧾 Compra / Gasto' : '💶 Venta / Ingreso'}
              </button>
            ))}
          </div>
        </div>
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
        >
          <div>{inp('Fecha', 'date', 'date')}</div>
          <div>{inp('Nº factura', 'number')}</div>
        </div>
        {inp(inv.type === 'compra' ? 'Proveedor' : 'Cliente', 'supplier')}
        {inp('Descripción', 'description')}
        <div style={{ marginBottom: 12 }}>
          <label
            style={{
              fontSize: 12,
              color: '#6b7280',
              display: 'block',
              marginBottom: 4,
            }}
          >
            País
          </label>
          <select
            value={inv.country || 'NL'}
            onChange={(e) => set('country', e.target.value)}
            style={{
              width: '100%',
              border: '1px solid #d1d5db',
              borderRadius: 6,
              padding: '7px 10px',
              fontSize: 13,
            }}
          >
            {['NL', 'ES', 'DE', 'FR', 'BE', 'IT', 'PT', 'PL', 'Other'].map(
              (c) => (
                <option key={c}>{c}</option>
              )
            )}
          </select>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 8,
          }}
        >
          <div>{inp('Base (€)', 'base_amount', 'number')}</div>
          <div>
            <label
              style={{
                fontSize: 12,
                color: '#6b7280',
                display: 'block',
                marginBottom: 4,
              }}
            >
              BTW %
            </label>
            <select
              value={inv.btw_rate}
              onChange={(e) => set('btw_rate', parseFloat(e.target.value))}
              style={{
                width: '100%',
                border: '1px solid #d1d5db',
                borderRadius: 6,
                padding: '7px 10px',
                fontSize: 13,
              }}
            >
              {BTW_RATES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.value}%
                </option>
              ))}
            </select>
          </div>
          <div>{inp('BTW (€)', 'btw_amount', 'number')}</div>
        </div>
        <div
          style={{
            background: '#f9fafb',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 13, color: '#6b7280' }}>Total factura</span>
          <span style={{ fontSize: 18, fontWeight: 600 }}>
            {fmt(inv.total_amount)}
          </span>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label
            style={{
              fontSize: 12,
              color: '#6b7280',
              display: 'block',
              marginBottom: 4,
            }}
          >
            Notas
          </label>
          <textarea
            value={inv.notes || ''}
            onChange={(e) => set('notes', e.target.value)}
            style={{
              width: '100%',
              border: '1px solid #d1d5db',
              borderRadius: 6,
              padding: '7px 10px',
              fontSize: 13,
              resize: 'vertical',
              minHeight: 60,
              boxSizing: 'border-box',
            }}
          />
        </div>
        <button
          onClick={() => onSave(inv)}
          disabled={loading}
          style={{
            width: '100%',
            background: loading ? '#9ca3af' : '#1e3a5f',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '11px',
            fontSize: 14,
            fontWeight: 500,
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? 'Guardando...' : 'Guardar factura'}
        </button>
      </div>
    </div>
  );
}

function AIModal({ onClose, onImport }) {
  const [mode, setMode] = useState('pdf');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [multiResults, setMultiResults] = useState([]);
  const [multiIdx, setMultiIdx] = useState(0);
  const [err, setErr] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState('');
  const fileRef = useRef();

  const PROMPT = (
    content
  ) => `Eres asistente contable para PuraSangre V.O.F. (BTW NL869102722B01), empresa de importación/exportación de alimentos. Devuelve JSON puro sin markdown:
{"type":"compra|venta","date":"YYYY-MM-DD","number":"","supplier":"","description":"","base_amount":0,"btw_rate":0|9|21,"btw_amount":0,"total_amount":0,"country":"NL","notes":""}
Alimentos=9%, servicios=21%, intracomunitario/exportación=0%. País=código ISO 2 letras. Fecha obligatoria.
${content}`;

  const parseAI = (raw) => {
    const text = raw.replace(/```json|```/g, '').trim();
    const p = JSON.parse(text);
    return {
      ...emptyInvoice(),
      ...p,
      base_amount: round2(parseFloat(p.base_amount) || 0),
      btw_amount: round2(parseFloat(p.btw_amount) || 0),
      total_amount: round2(parseFloat(p.total_amount) || 0),
    };
  };

  const analyzeB64 = async (b64, mtype) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: mtype === 'application/pdf' ? 'document' : 'image',
                source: { type: 'base64', media_type: mtype, data: b64 },
              },
              {
                type: 'text',
                text: PROMPT('Extrae los datos de la factura adjunta.'),
              },
            ],
          },
        ],
      }),
    });
    const d = await res.json();
    return parseAI(d.content?.map((c) => c.text || '').join('') || '');
  };

  const analyzeText = async (txt) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [
          { role: 'user', content: PROMPT(`\nTexto:\n${txt.slice(0, 3000)}`) },
        ],
      }),
    });
    const d = await res.json();
    return parseAI(d.content?.map((c) => c.text || '').join('') || '');
  };

  const toB64 = (f) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result.split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(f);
    });

  const handleFiles = async (files) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    setLoading(true);
    setErr(null);
    setResult(null);
    setMultiResults([]);
    setFileName(arr.length === 1 ? arr[0].name : `${arr.length} archivos`);
    try {
      const parsed = [];
      for (const f of arr) {
        if (!f.type.startsWith('image/') && f.type !== 'application/pdf') {
          setErr('Solo PDF e imágenes.');
          setLoading(false);
          return;
        }
        parsed.push(await analyzeB64(await toB64(f), f.type));
      }
      if (parsed.length === 1) setResult(parsed[0]);
      else {
        setMultiResults(parsed);
        setMultiIdx(0);
      }
    } catch {
      setErr('No se pudo leer la factura. Prueba con texto manual.');
    }
    setLoading(false);
  };

  const analyze = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setErr(null);
    setResult(null);
    try {
      setResult(await analyzeText(text));
    } catch {
      setErr('No se pudo reconocer. Revisa el texto.');
    }
    setLoading(false);
  };

  const reset = () => {
    setResult(null);
    setMultiResults([]);
    setText('');
    setFileName('');
  };

  const ResultCard = ({ inv, onImp, onRetry }) => (
    <div
      style={{
        background: '#f0fdf4',
        border: '1px solid #86efac',
        borderRadius: 8,
        padding: 16,
        marginBottom: 16,
      }}
    >
      <div
        style={{
          fontWeight: 500,
          fontSize: 14,
          marginBottom: 10,
          color: '#166534',
        }}
      >
        ✅ Factura reconocida — Revisa:
      </div>
      {[
        ['Tipo', inv.type === 'venta' ? 'Venta' : 'Compra'],
        ['Fecha', inv.date],
        ['Nº', inv.number || '—'],
        ['Proveedor/Cliente', inv.supplier],
        ['Descripción', inv.description],
        ['Base', fmt(inv.base_amount)],
        ['BTW %', inv.btw_rate + '%'],
        ['BTW €', fmt(inv.btw_amount)],
        ['Total', fmt(inv.total_amount)],
        ['País', inv.country],
      ].map(([k, v]) => (
        <div key={k} style={{ display: 'flex', fontSize: 13, marginBottom: 4 }}>
          <span style={{ color: '#6b7280', width: 140, flexShrink: 0 }}>
            {k}
          </span>
          <span style={{ fontWeight: 500 }}>{v}</span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button
          onClick={() => onImp(inv)}
          style={{
            flex: 1,
            background: '#166534',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '10px',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          Importar esta factura
        </button>
        <button
          onClick={onRetry}
          style={{
            padding: '10px 16px',
            border: '1px solid #d1d5db',
            borderRadius: 8,
            background: '#fff',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          Intentar de nuevo
        </button>
      </div>
    </div>
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.4)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: 28,
          width: 600,
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            🤖 Importar factura con IA
          </h3>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 20,
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {[
            ['pdf', '📎 Subir PDF / Imagen'],
            ['text', '✏️ Pegar texto'],
          ].map(([v, l]) => (
            <button
              key={v}
              onClick={() => setMode(v)}
              style={{
                flex: 1,
                padding: '9px',
                borderRadius: 8,
                border: '1px solid',
                borderColor: mode === v ? '#7c3aed' : '#d1d5db',
                background: mode === v ? '#f5f3ff' : '#fff',
                color: mode === v ? '#7c3aed' : '#374151',
                fontWeight: mode === v ? 500 : 400,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {l}
            </button>
          ))}
        </div>
        {mode === 'pdf' && !result && multiResults.length === 0 && (
          <div>
            <div
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFiles(e.dataTransfer.files);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onClick={() => fileRef.current.click()}
              style={{
                border: `2px dashed ${dragOver ? '#7c3aed' : '#d1d5db'}`,
                borderRadius: 12,
                padding: '36px 20px',
                textAlign: 'center',
                cursor: 'pointer',
                background: dragOver ? '#f5f3ff' : '#fafafa',
                marginBottom: 12,
              }}
            >
              <div style={{ fontSize: 40, marginBottom: 8 }}>📎</div>
              <div style={{ fontSize: 14, fontWeight: 500, color: '#374151' }}>
                {loading
                  ? 'Analizando...'
                  : fileName || 'Arrastra aquí tu factura'}
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                PDF, JPG o PNG · Varias facturas a la vez
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/*"
                multiple
                hidden
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
            {!loading && (
              <button
                onClick={() => fileRef.current.click()}
                style={{
                  width: '100%',
                  background: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '11px',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Seleccionar archivo(s)
              </button>
            )}
            {loading && (
              <div
                style={{
                  textAlign: 'center',
                  color: '#7c3aed',
                  fontSize: 13,
                  marginTop: 8,
                }}
              >
                ⏳ Procesando con IA…
              </div>
            )}
          </div>
        )}
        {mode === 'text' && !result && multiResults.length === 0 && (
          <div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              placeholder="Pega aquí el texto de la factura..."
              style={{
                width: '100%',
                border: '1px solid #d1d5db',
                borderRadius: 8,
                padding: '10px',
                fontSize: 13,
                resize: 'vertical',
                boxSizing: 'border-box',
                marginBottom: 12,
              }}
            />
            <button
              onClick={analyze}
              disabled={loading || !text.trim()}
              style={{
                background: loading ? '#9ca3af' : '#1e3a5f',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '10px 24px',
                fontSize: 14,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Analizando...' : 'Analizar factura'}
            </button>
          </div>
        )}
        {err && (
          <div
            style={{
              color: '#ef4444',
              fontSize: 13,
              marginTop: 12,
              background: '#fef2f2',
              padding: '10px 12px',
              borderRadius: 8,
            }}
          >
            {err}
          </div>
        )}
        {result && (
          <ResultCard
            inv={result}
            onImp={(inv) => {
              onImport(inv);
            }}
            onRetry={reset}
          />
        )}
        {multiResults.length > 0 && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 500 }}>
                Factura {multiIdx + 1} de {multiResults.length}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  disabled={multiIdx === 0}
                  onClick={() => setMultiIdx((i) => i - 1)}
                  style={{
                    padding: '4px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    background: '#fff',
                    cursor: multiIdx === 0 ? 'not-allowed' : 'pointer',
                    opacity: multiIdx === 0 ? 0.4 : 1,
                  }}
                >
                  ‹
                </button>
                <button
                  disabled={multiIdx === multiResults.length - 1}
                  onClick={() => setMultiIdx((i) => i + 1)}
                  style={{
                    padding: '4px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    background: '#fff',
                    cursor:
                      multiIdx === multiResults.length - 1
                        ? 'not-allowed'
                        : 'pointer',
                    opacity: multiIdx === multiResults.length - 1 ? 0.4 : 1,
                  }}
                >
                  ›
                </button>
              </div>
            </div>
            <ResultCard
              inv={multiResults[multiIdx]}
              onImp={(inv) => {
                onImport(inv);
                if (multiIdx < multiResults.length - 1)
                  setMultiIdx((i) => i + 1);
                else reset();
              }}
              onRetry={reset}
            />
            <button
              onClick={() => {
                multiResults.forEach((inv) => onImport(inv));
                reset();
              }}
              style={{
                width: '100%',
                background: '#1e3a5f',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '10px',
                fontSize: 13,
                cursor: 'pointer',
                marginTop: -8,
              }}
            >
              Importar todas ({multiResults.length}) de una vez
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReportView({ invoices, year, q }) {
  const qI = getQuarterInvoices(invoices, year, q);
  const v = qI.filter((i) => i.type === 'venta'),
    c = qI.filter((i) => i.type === 'compra');
  const sB = (a) =>
    a.reduce((s, i) => s + round2(parseFloat(i.base_amount) || 0), 0);
  const sT = (a) =>
    a.reduce((s, i) => s + round2(parseFloat(i.btw_amount) || 0), 0);
  const v21 = v.filter((i) => i.btw_rate === 21),
    v9 = v.filter((i) => i.btw_rate === 9),
    v0 = v.filter((i) => i.btw_rate === 0);
  const vI = v.filter((i) => i.btw_rate === 0 && i.country !== 'NL');
  const bc = sT(v),
    bp = sT(c),
    saldo = round2(bc - bp);
  const row = (label, rub, base, btw, hi = false) => (
    <tr
      key={rub}
      style={{
        borderBottom: '1px solid #f3f4f6',
        background: hi ? '#fef9c3' : 'transparent',
      }}
    >
      <td style={{ padding: '9px 12px', fontSize: 12, color: '#6b7280' }}>
        {rub}
      </td>
      <td style={{ padding: '9px 12px', fontSize: 13 }}>{label}</td>
      <td style={{ padding: '9px 12px', fontSize: 13, textAlign: 'right' }}>
        {fmt(base)}
      </td>
      <td
        style={{
          padding: '9px 12px',
          fontSize: 13,
          textAlign: 'right',
          fontWeight: hi ? 600 : 400,
        }}
      >
        {fmt(btw)}
      </td>
    </tr>
  );
  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div
        style={{
          background: '#1e3a5f',
          color: '#fff',
          borderRadius: 10,
          padding: '20px 24px',
          marginBottom: 20,
        }}
      >
        <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 4 }}>
          AANGIFTE OMZETBELASTING (BTW)
        </div>
        <div style={{ fontSize: 18, fontWeight: 600 }}>{COMPANY.name}</div>
        <div style={{ fontSize: 13, opacity: 0.8, marginTop: 4 }}>
          BTW-nummer: {COMPANY.btw} · KVK: {COMPANY.kvk}
        </div>
        <div style={{ fontSize: 13, opacity: 0.8 }}>
          Tijdvak: {q} {year} ({quarterLabel(q)})
        </div>
      </div>
      {[
        {
          title: 'Rubriek 1 — Prestaties binnenland',
          rows: [
            row('Leveringen belast 21%', '1a', sB(v21), sT(v21)),
            row('Leveringen belast 9%', '1b', sB(v9), sT(v9)),
            row('Leveringen 0% of niet belast', '1e', sB(v0), 0),
          ],
        },
        {
          title: 'Rubriek 3 — Prestaties buiten Nederland',
          rows: [
            row(
              'Uitvoer buiten EU',
              '3a',
              sB(v.filter((i) => i.country === 'Other')),
              0
            ),
            row('Intracommunautaire leveringen', '3b', sB(vI), 0),
          ],
        },
        {
          title: 'Rubriek 5 — Voorbelasting',
          rows: [row('Aftrekbare voorbelasting', '5b', sB(c), sT(c), true)],
        },
      ].map((s) => (
        <div
          key={s.title}
          style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: 10,
            overflow: 'hidden',
            marginBottom: 16,
          }}
        >
          <div
            style={{
              padding: '14px 16px',
              background: '#f9fafb',
              fontWeight: 500,
              fontSize: 14,
              borderBottom: '1px solid #e5e7eb',
            }}
          >
            {s.title}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                {['Rubriek', 'Omschrijving', 'Omzet excl. BTW', 'BTW'].map(
                  (h, i) => (
                    <th
                      key={h}
                      style={{
                        padding: '8px 12px',
                        fontSize: 11,
                        color: '#9ca3af',
                        textAlign: i > 1 ? 'right' : 'left',
                        width: i === 0 ? 80 : undefined,
                      }}
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>{s.rows}</tbody>
          </table>
        </div>
      ))}
      <div
        style={{
          background: saldo >= 0 ? '#fef2f2' : '#f0fdf4',
          border: `1px solid ${saldo >= 0 ? '#fca5a5' : '#86efac'}`,
          borderRadius: 10,
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: saldo >= 0 ? '#991b1b' : '#166534',
            }}
          >
            {saldo >= 0
              ? '🔴 Rubriek 9 — Te betalen BTW'
              : '🟢 Rubriek 9 — Te ontvangen BTW'}
          </div>
          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>
            BTW cobrado ({fmt(bc)}) − BTW pagado ({fmt(bp)})
          </div>
        </div>
        <div
          style={{
            fontSize: 28,
            fontWeight: 700,
            color: saldo >= 0 ? '#991b1b' : '#166534',
          }}
        >
          {fmt(Math.abs(saldo))}
        </div>
      </div>
      <div
        style={{
          marginTop: 16,
          fontSize: 12,
          color: '#9ca3af',
          textAlign: 'center',
        }}
      >
        Generado por PuraSangre Accounting ·{' '}
        {new Date().toLocaleDateString('nl-NL')} · {qI.length} facturas
      </div>
    </div>
  );
}

// ── MAIN APP ───────────────────────────────────────────────────────────────────
export default function App() {
  const [session, setSession] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [savingInv, setSavingInv] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [activeYear, setActiveYear] = useState(2026);
  const [activeQ, setActiveQ] = useState('Q2');
  const [showAdd, setShowAdd] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [editInv, setEditInv] = useState(null);
  const [filterType, setFilterType] = useState('all');
  const [toast, setToast] = useState(null);
  const [dupWarning, setDupWarning] = useState(null);
  const [showLogout, setShowLogout] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const timerRef = useRef();
  const backupRef = useRef();

  const showToast = (msg, type = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Session timeout 30min
  const resetTimer = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      handleLogout(true);
    }, 30 * 60 * 1000);
  }, []);

  useEffect(() => {
    if (!session) return;
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, resetTimer));
    resetTimer();
    return () => {
      events.forEach((e) => window.removeEventListener(e, resetTimer));
      clearTimeout(timerRef.current);
    };
  }, [session, resetTimer]);

  const loadInvoices = async () => {
    setLoadingData(true);
    try {
      const data = await db.getInvoices();
      setInvoices(data || []);
    } catch (e) {
      showToast('Error cargando facturas: ' + e.message, 'err');
    }
    setLoadingData(false);
  };

  const handleLogin = async (user) => {
    setSession(user);
    await loadInvoices();
  };

  const handleLogout = async (auto = false) => {
    clearTimeout(timerRef.current);
    try {
      await auth.logout();
    } catch {}
    window.__sbToken = null;
    setSession(null);
    setInvoices([]);
    setShowLogout(false);
    if (auto) showToast('Sesión cerrada por inactividad', 'warn');
  };

  const saveInvoice = async (inv) => {
    // Validate
    if (!inv.date) {
      showToast('La fecha es obligatoria', 'err');
      return;
    }
    if (!inv.supplier.trim()) {
      showToast('El proveedor/cliente es obligatorio', 'err');
      return;
    }
    if ((parseFloat(inv.base_amount) || 0) <= 0) {
      showToast('La base imponible debe ser mayor que 0', 'err');
      return;
    }

    const safe = {
      type: inv.type,
      date: inv.date,
      number: sanitize(inv.number || ''),
      supplier: sanitize(inv.supplier),
      description: sanitize(inv.description || ''),
      base_amount: round2(parseFloat(inv.base_amount) || 0),
      btw_rate: parseFloat(inv.btw_rate) || 0,
      btw_amount: round2(parseFloat(inv.btw_amount) || 0),
      total_amount: round2(parseFloat(inv.total_amount) || 0),
      country: inv.country || 'NL',
      notes: sanitize(inv.notes || ''),
      created_by: session?.short || session?.email,
    };

    // Duplicate check
    const dup = findDuplicate(invoices, { ...safe, id: inv.id });
    if (dup) {
      setDupWarning({
        existing: dup,
        incoming: safe,
        resolve: async (action) => {
          setDupWarning(null);
          if (action === 'save') await doSave(inv.id, safe);
          else showToast('Guardado cancelado', 'warn');
        },
      });
      return;
    }
    await doSave(inv.id, safe);
  };

  const doSave = async (id, safe) => {
    setSavingInv(true);
    try {
      if (id && invoices.find((i) => i.id === id)) {
        await db.updateInvoice(id, safe);
        setInvoices((prev) =>
          prev.map((i) => (i.id === id ? { ...i, ...safe } : i))
        );
        await db.log({
          user_id: session.id,
          username: session.short,
          action: 'edit',
          details: `Editada factura ${safe.number || ''} - ${safe.supplier}`,
        });
        showToast('Factura actualizada ✓');
      } else {
        const [created] = await db.createInvoice(safe);
        setInvoices((prev) => [created, ...prev]);
        await db.log({
          user_id: session.id,
          username: session.short,
          action: 'create',
          details: `Nueva factura ${safe.number || ''} - ${safe.supplier}`,
        });
        showToast('Factura guardada ✓');
      }
      setShowAdd(false);
      setEditInv(null);
    } catch (e) {
      showToast('Error al guardar: ' + e.message, 'err');
    }
    setSavingInv(false);
  };

  const deleteInvoice = async (id) => {
    if (!confirm('¿Eliminar esta factura? Esta acción no se puede deshacer.'))
      return;
    try {
      await db.deleteInvoice(id);
      const inv = invoices.find((i) => i.id === id);
      setInvoices((prev) => prev.filter((i) => i.id !== id));
      await db.log({
        user_id: session.id,
        username: session.short,
        action: 'delete',
        details: `Eliminada factura ${inv?.number || ''} - ${
          inv?.supplier || ''
        }`,
      });
      showToast('Factura eliminada', 'warn');
    } catch (e) {
      showToast('Error al eliminar: ' + e.message, 'err');
    }
  };

  const importAI = async (inv) => {
    const dup = findDuplicate(invoices, inv);
    if (dup) {
      setDupWarning({
        existing: dup,
        incoming: inv,
        resolve: async (action) => {
          setDupWarning(null);
          if (action === 'save') {
            await doSave(null, inv);
          } else showToast('Importación cancelada', 'warn');
          setShowAI(false);
        },
      });
      return;
    }
    await doSave(null, inv);
    setShowAI(false);
  };

  if (!session) return <LoginScreen onLogin={handleLogin} />;

  const qInvoices = getQuarterInvoices(invoices, activeYear, activeQ);
  const filtered = qInvoices
    .filter((i) => filterType === 'all' || i.type === filterType)
    .filter(
      (i) =>
        !searchQ ||
        [i.supplier, i.description, i.number, i.notes]
          .join(' ')
          .toLowerCase()
          .includes(searchQ.toLowerCase())
    );

  const tabs = [
    { id: 'dashboard', label: '📊 Dashboard' },
    { id: 'facturas', label: '🧾 Facturas' },
    { id: 'graficas', label: '📈 Gráficas' },
    { id: 'informe', label: '📋 Informe BTW' },
    { id: 'empresa', label: '🏢 Empresa' },
  ];

  return (
    <div
      style={{
        fontFamily: 'system-ui,sans-serif',
        background: '#f8fafc',
        minHeight: '100vh',
      }}
    >
      {/* Header */}
      <div style={{ background: '#1e3a5f', color: '#fff', padding: '0 24px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            maxWidth: 1100,
            margin: '0 auto',
            height: 56,
            gap: 8,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                background: '#c0392b',
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 18,
              }}
            >
              🐴
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15 }}>PuraSangre</div>
              <div style={{ fontSize: 10, opacity: 0.7 }}>Contabilidad BTW</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select
              value={activeYear}
              onChange={(e) => setActiveYear(parseInt(e.target.value))}
              style={{
                background: 'rgba(255,255,255,0.15)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: 6,
                padding: '4px 8px',
                fontSize: 13,
              }}
            >
              {YEARS.map((y) => (
                <option key={y} value={y} style={{ color: '#111' }}>
                  {y}
                </option>
              ))}
            </select>
            {QUARTERS.map((q) => (
              <button
                key={q}
                onClick={() => setActiveQ(q)}
                style={{
                  background:
                    activeQ === q ? 'rgba(255,255,255,0.25)' : 'transparent',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: 6,
                  padding: '4px 10px',
                  fontSize: 13,
                  cursor: 'pointer',
                  fontWeight: activeQ === q ? 600 : 400,
                }}
              >
                {q}
              </button>
            ))}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            {/* Sync indicator */}
            {loadingData && (
              <span style={{ fontSize: 11, opacity: 0.7 }}>⏳ Cargando…</span>
            )}
            <button
              onClick={loadInvoices}
              title="Sincronizar"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#fff',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              🔄
            </button>
            <button
              onClick={() => {
                const ok = exportBackup(invoices);
                if (ok) showToast('Backup descargado ✓');
                else showToast('Error al generar backup', 'err');
              }}
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#fff',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              💾 Backup
            </button>
            <div style={{ fontSize: 12, fontWeight: 500, opacity: 0.9 }}>
              👤 {session.short}
            </div>
            <button
              onClick={() => setShowLogout(true)}
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#fff',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Salir
            </button>
          </div>
        </div>
        <div
          style={{ display: 'flex', gap: 0, maxWidth: 1100, margin: '0 auto' }}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                background: 'none',
                border: 'none',
                color: '#fff',
                padding: '10px 16px',
                fontSize: 13,
                cursor: 'pointer',
                borderBottom: `2px solid ${
                  activeTab === t.id ? '#fff' : 'transparent'
                }`,
                opacity: activeTab === t.id ? 1 : 0.6,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 16px' }}>
        {/* DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div>
            <div
              style={{
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                  Dashboard — {activeQ} {activeYear}
                </h2>
                <p
                  style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}
                >
                  {quarterLabel(activeQ)}
                </p>
              </div>
              <div
                style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 8,
                  padding: '8px 14px',
                  fontSize: 12,
                  color: '#1e40af',
                }}
              >
                🌐 Datos compartidos · Sincronizado con Supabase
              </div>
            </div>
            <BTWSummary invoices={qInvoices} />
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 16,
              }}
            >
              {[
                {
                  label: 'Facturas de compra',
                  count: qInvoices.filter((i) => i.type === 'compra').length,
                  color: '#92400e',
                },
                {
                  label: 'Facturas de venta',
                  count: qInvoices.filter((i) => i.type === 'venta').length,
                  color: '#166534',
                },
              ].map((c) => (
                <div
                  key={c.label}
                  style={{
                    background: '#fff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 10,
                    padding: '18px 20px',
                  }}
                >
                  <div style={{ fontSize: 12, color: '#6b7280' }}>
                    {c.label}
                  </div>
                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 700,
                      color: c.color,
                      margin: '4px 0',
                    }}
                  >
                    {c.count}
                  </div>
                  <div style={{ fontSize: 12, color: '#9ca3af' }}>
                    en {activeQ} {activeYear}
                  </div>
                </div>
              ))}
            </div>
            {loadingData && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '40px 0',
                  color: '#9ca3af',
                }}
              >
                ⏳ Cargando facturas…
              </div>
            )}
            {!loadingData && qInvoices.length === 0 && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '48px 0',
                  color: '#9ca3af',
                  marginTop: 16,
                }}
              >
                <div style={{ fontSize: 40, marginBottom: 12 }}>📂</div>
                <div style={{ fontSize: 15, fontWeight: 500 }}>
                  No hay facturas en {activeQ} {activeYear}
                </div>
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  Ve a "Facturas" para añadir o importar
                </div>
              </div>
            )}
          </div>
        )}

        {/* FACTURAS */}
        {activeTab === 'facturas' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                  Facturas — {activeQ} {activeYear}
                </h2>
                <p
                  style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}
                >
                  {filtered.length} facturas
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowAI(true)}
                  style={{
                    background: '#7c3aed',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 16px',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  🤖 Importar con IA
                </button>
                <button
                  onClick={() => {
                    setEditInv(null);
                    setShowAdd(true);
                  }}
                  style={{
                    background: '#1e3a5f',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 16px',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  + Nueva factura
                </button>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                marginBottom: 12,
                flexWrap: 'wrap',
              }}
            >
              {[
                ['all', 'Todas'],
                ['compra', 'Compras'],
                ['venta', 'Ventas'],
              ].map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setFilterType(v)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filterType === v ? '#1e3a5f' : '#d1d5db',
                    background: filterType === v ? '#1e3a5f' : '#fff',
                    color: filterType === v ? '#fff' : '#374151',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  {l}
                </button>
              ))}
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="🔍 Buscar proveedor, descripción..."
                style={{
                  flex: 1,
                  minWidth: 180,
                  border: '1px solid #d1d5db',
                  borderRadius: 20,
                  padding: '6px 14px',
                  fontSize: 13,
                  outline: 'none',
                }}
              />
            </div>
            <BTWSummary invoices={qInvoices} />
            <div
              style={{
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: 10,
                overflow: 'auto',
              }}
            >
              {loadingData ? (
                <div
                  style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}
                >
                  ⏳ Cargando…
                </div>
              ) : filtered.length === 0 ? (
                <div
                  style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}
                >
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🧾</div>
                  <div>No hay facturas. Añade una o importa con IA.</div>
                </div>
              ) : (
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    minWidth: 820,
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        background: '#f9fafb',
                        borderBottom: '1px solid #e5e7eb',
                      }}
                    >
                      {[
                        'Fecha',
                        'Tipo',
                        'Nº',
                        'Proveedor/Cliente',
                        'Descripción',
                        'Base',
                        'BTW%',
                        'BTW€',
                        'Total',
                        'Por',
                        '',
                      ].map((h) => (
                        <th
                          key={h}
                          style={{
                            padding: '10px 8px',
                            fontSize: 11,
                            color: '#9ca3af',
                            textAlign: ['Base', 'BTW€', 'Total'].includes(h)
                              ? 'right'
                              : 'left',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((inv) => (
                      <tr
                        key={inv.id}
                        style={{ borderBottom: '1px solid #f3f4f6' }}
                      >
                        <td style={{ padding: '10px 8px', fontSize: 13 }}>
                          {inv.date}
                        </td>
                        <td style={{ padding: '10px 8px', fontSize: 13 }}>
                          <span
                            style={{
                              background:
                                inv.type === 'venta' ? '#dcfce7' : '#fef9c3',
                              color:
                                inv.type === 'venta' ? '#166534' : '#92400e',
                              borderRadius: 4,
                              padding: '2px 8px',
                              fontSize: 11,
                              fontWeight: 500,
                            }}
                          >
                            {inv.type === 'venta' ? 'Venta' : 'Compra'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 8px', fontSize: 13 }}>
                          {inv.number || '—'}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            maxWidth: 140,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {inv.supplier}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            maxWidth: 140,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {inv.description}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            textAlign: 'right',
                          }}
                        >
                          {fmt(inv.base_amount)}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            textAlign: 'center',
                          }}
                        >
                          {inv.btw_rate}%
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            textAlign: 'right',
                          }}
                        >
                          {fmt(inv.btw_amount)}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 13,
                            textAlign: 'right',
                            fontWeight: 500,
                          }}
                        >
                          {fmt(inv.total_amount)}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontSize: 11,
                            color: '#9ca3af',
                          }}
                        >
                          {inv.created_by || '—'}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <button
                            onClick={() => {
                              setEditInv(inv);
                              setShowAdd(true);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#3b82f6',
                              marginRight: 8,
                              fontSize: 13,
                            }}
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => deleteInvoice(inv.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#ef4444',
                              fontSize: 13,
                            }}
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* GRÁFICAS */}
        {activeTab === 'graficas' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 20,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                  Gráficas — {activeQ} {activeYear}
                </h2>
                <p
                  style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}
                >
                  {quarterLabel(activeQ)}
                </p>
              </div>
              <button
                onClick={() => exportExcel(qInvoices, activeQ, activeYear)}
                style={{
                  background: '#166534',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 16px',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                📤 Exportar Excel
              </button>
            </div>
            {qInvoices.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '60px 0',
                  color: '#9ca3af',
                }}
              >
                <div style={{ fontSize: 40, marginBottom: 12 }}>📈</div>
                <div style={{ fontSize: 15, fontWeight: 500 }}>
                  No hay datos en {activeQ} {activeYear}
                </div>
              </div>
            ) : (
              <div
                style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
              >
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 12,
                    padding: '20px 24px',
                  }}
                >
                  <div
                    style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}
                  >
                    Ingresos vs Gastos por mes
                  </div>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={monthlyData(qInvoices, activeQ, activeYear)}
                      margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                      <XAxis dataKey="mes" tick={{ fontSize: 13 }} />
                      <YAxis
                        tick={{ fontSize: 12 }}
                        tickFormatter={(v) => `€${v.toLocaleString('nl-NL')}`}
                      />
                      <Tooltip formatter={(v) => fmt(v)} />
                      <Legend />
                      <Bar
                        dataKey="Ingresos"
                        fill="#1a7f4b"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Gastos"
                        fill="#b45309"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 12,
                    padding: '20px 24px',
                  }}
                >
                  <div
                    style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}
                  >
                    BTW acumulado por mes
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart
                      data={monthlyData(qInvoices, activeQ, activeYear)}
                      margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                      <XAxis dataKey="mes" tick={{ fontSize: 13 }} />
                      <YAxis
                        tick={{ fontSize: 12 }}
                        tickFormatter={(v) => `€${v.toLocaleString('nl-NL')}`}
                      />
                      <Tooltip formatter={(v) => fmt(v)} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="BTW cobrado"
                        stroke="#3b82f6"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="BTW pagado"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="Saldo BTW"
                        stroke="#c0392b"
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 12,
                    padding: '20px 24px',
                  }}
                >
                  <div
                    style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}
                  >
                    Ventas por tipo de BTW
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr 1fr',
                      gap: 12,
                    }}
                  >
                    {[
                      { rate: 0, label: '0%', color: '#6b7280' },
                      { rate: 9, label: '9%', color: '#1a7f4b' },
                      { rate: 21, label: '21%', color: '#1e3a5f' },
                    ].map(({ rate, label, color }) => {
                      const rows = qInvoices.filter(
                        (i) => i.type === 'venta' && i.btw_rate === rate
                      );
                      const base = rows.reduce(
                        (s, i) => s + round2(parseFloat(i.base_amount) || 0),
                        0
                      );
                      return (
                        <div
                          key={rate}
                          style={{
                            border: '1px solid #e5e7eb',
                            borderRadius: 10,
                            padding: '14px 16px',
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11,
                              color: '#9ca3af',
                              marginBottom: 4,
                            }}
                          >
                            Ventas BTW {label}
                          </div>
                          <div style={{ fontSize: 20, fontWeight: 700, color }}>
                            {fmt(base)}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: '#9ca3af',
                              marginTop: 4,
                            }}
                          >
                            {rows.length} facturas
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* INFORME */}
        {activeTab === 'informe' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 20,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                  Informe BTW — {activeQ} {activeYear}
                </h2>
                <p
                  style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}
                >
                  Aangifte Omzetbelasting para Belastingdienst
                </p>
              </div>
              <button
                onClick={() => window.print()}
                style={{
                  background: '#1e3a5f',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 16px',
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                🖨️ Imprimir / PDF
              </button>
            </div>
            <ReportView invoices={invoices} year={activeYear} q={activeQ} />
          </div>
        )}

        {/* EMPRESA */}
        {activeTab === 'empresa' && (
          <div style={{ maxWidth: 600 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 20 }}>
              Datos de empresa
            </h2>
            <div
              style={{
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              {[
                ['Nombre', COMPANY.name],
                ['Forma jurídica', 'Vennootschap Onder Firma (V.O.F.)'],
                ['KVK-nummer', COMPANY.kvk],
                ['BTW-nummer', COMPANY.btw],
                ['RSIN', COMPANY.rsin],
                ['Adres', COMPANY.address],
                ['Telefoon', COMPANY.phone],
                ['Email', COMPANY.email],
                ['Vennoten', COMPANY.partners.join(' · ')],
                ['Activiteit', COMPANY.activity],
                ['BTW tarieven', '0% · 9% · 21%'],
                ['Markten', 'Nederland · EU · Export'],
              ].map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    borderBottom: '1px solid #f3f4f6',
                    padding: '13px 20px',
                  }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      color: '#6b7280',
                      width: 160,
                      flexShrink: 0,
                    }}
                  >
                    {k}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{v}</span>
                </div>
              ))}
            </div>
            <div
              style={{
                marginTop: 12,
                background: '#f0fdf4',
                border: '1px solid #86efac',
                borderRadius: 10,
                padding: '14px 18px',
                fontSize: 13,
                color: '#166534',
              }}
            >
              🌐 Base de datos: Supabase (West EU) · Datos compartidos entre
              socios · Cifrado en tránsito y en reposo
            </div>
            <div
              style={{
                marginTop: 12,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 10,
                padding: '14px 18px',
                fontSize: 13,
                color: '#1e40af',
              }}
            >
              🔐 Sesión activa: <strong>{session?.name}</strong> · Cierre
              automático tras 30 min de inactividad
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showAdd && (
        <InvoiceForm
          initial={editInv || emptyInvoice()}
          onSave={saveInvoice}
          onClose={() => {
            setShowAdd(false);
            setEditInv(null);
          }}
          loading={savingInv}
        />
      )}
      {showAI && (
        <AIModal onClose={() => setShowAI(false)} onImport={importAI} />
      )}

      {/* Logout confirm */}
      {showLogout && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            zIndex: 200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 28,
              width: 340,
              textAlign: 'center',
              boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ fontSize: 36, marginBottom: 12 }}>🔐</div>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>¿Cerrar sesión?</h3>
            <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 20 }}>
              Se cerrará tu sesión en Supabase.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setShowLogout(false)}
                style={{
                  flex: 1,
                  padding: '10px',
                  border: '1px solid #d1d5db',
                  borderRadius: 8,
                  background: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                onClick={() => handleLogout(false)}
                style={{
                  flex: 1,
                  padding: '10px',
                  border: 'none',
                  borderRadius: 8,
                  background: '#c0392b',
                  color: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate warning */}
      {dupWarning && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            zIndex: 200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 28,
              width: 420,
              boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
            }}
          >
            <div
              style={{ fontSize: 32, marginBottom: 12, textAlign: 'center' }}
            >
              ⚠️
            </div>
            <h3
              style={{ margin: '0 0 8px', fontSize: 16, textAlign: 'center' }}
            >
              Posible factura duplicada
            </h3>
            <p
              style={{
                fontSize: 13,
                color: '#6b7280',
                marginBottom: 16,
                textAlign: 'center',
              }}
            >
              Ya existe una factura con el mismo número y proveedor.
            </p>
            <div
              style={{
                background: '#fef9c3',
                border: '1px solid #fcd34d',
                borderRadius: 8,
                padding: '12px 14px',
                marginBottom: 16,
              }}
            >
              {[
                ['Nº', dupWarning.existing.number],
                ['Proveedor', dupWarning.existing.supplier],
                ['Fecha', dupWarning.existing.date],
                ['Total', fmt(dupWarning.existing.total_amount)],
              ].map(([k, v]) => (
                <div
                  key={k}
                  style={{ display: 'flex', fontSize: 12, marginBottom: 2 }}
                >
                  <span style={{ color: '#92400e', width: 80 }}>{k}</span>
                  <span style={{ fontWeight: 500 }}>{v}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => dupWarning.resolve('cancel')}
                style={{
                  flex: 1,
                  padding: '10px',
                  border: '1px solid #d1d5db',
                  borderRadius: 8,
                  background: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                onClick={() => dupWarning.resolve('save')}
                style={{
                  flex: 1,
                  padding: '10px',
                  border: 'none',
                  borderRadius: 8,
                  background: '#b45309',
                  color: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                Guardar igual
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} />
    </div>
  );
}
