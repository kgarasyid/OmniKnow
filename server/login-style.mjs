export const LOGIN_STYLE = `
*{box-sizing:border-box}
body{font:16px system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#253047;min-height:100vh;display:grid;place-items:center;margin:0;padding:24px;background:#102945 url('/login-illustration.jpg') center/cover no-repeat}
main{width:min(100%,440px);max-height:calc(100vh - 48px);overflow:auto;background:rgba(255,255,255,.96);border:1px solid rgba(255,255,255,.8);border-radius:20px;padding:32px;box-shadow:0 24px 70px rgba(5,22,43,.27);backdrop-filter:blur(8px)}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:8px}.brand img{width:46px;height:46px;object-fit:contain}h1{color:#c8202e;margin:0;font-size:26px;letter-spacing:-.01em}h2{margin:10px 0 6px;font-size:18px}p{line-height:1.6}small{display:block;margin-top:18px;color:#677085;line-height:1.5}
label{display:block;margin:14px 0 6px;font-weight:600}input,button{font:inherit;width:100%;padding:12px;border-radius:8px}input{border:1px solid #aab0ba}button{margin-top:14px;background:#e90032;color:white;border:0;cursor:pointer}a.login-action{display:block;background:#e90032;color:white;padding:14px;border-radius:8px;text-decoration:none;text-align:center;font-weight:600}.note{background:#f9edf0;padding:10px;border-radius:8px}
button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #2459b4;outline-offset:3px}
@media(max-width:520px){body{padding:16px;background-position:center}main{max-height:calc(100vh - 32px);padding:24px}}
`;
