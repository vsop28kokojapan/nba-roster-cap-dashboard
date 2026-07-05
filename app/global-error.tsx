'use client';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ja">
      <body style={{ fontFamily: 'monospace', padding: 32, background: '#f5f8fb', margin: 0 }}>
        <h2 style={{ color: '#c0392b', marginBottom: 16 }}>クライアントエラー (診断用)</h2>
        <pre style={{ background: '#fff', padding: 16, borderRadius: 8, border: '1px solid #e0e8ef', overflowX: 'auto', fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
          {error?.message ?? '(no message)'}
          {'\n\n'}
          {error?.stack ?? '(no stack)'}
        </pre>
        {error?.digest && (
          <p style={{ fontSize: 11, color: '#8097aa', marginTop: 8 }}>digest: {error.digest}</p>
        )}
        <button onClick={reset} style={{ marginTop: 16, padding: '8px 20px', cursor: 'pointer', borderRadius: 8, border: '1px solid #d0dae4' }}>
          再試行
        </button>
      </body>
    </html>
  );
}
