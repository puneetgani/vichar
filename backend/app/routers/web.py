"""The page behind a shared link. It lets someone join from WhatsApp without the app."""

import json
from html import escape
from urllib.parse import quote

from fastapi import APIRouter
from fastapi.responses import HTMLResponse
from sqlalchemy import func, select

from app.config import API_PREFIX, settings
from app.models import FileKind, Membership, Pool, PoolFile, PoolStatus, User
from app.security import Db

router = APIRouter(tags=["web"], include_in_schema=False)

HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; img-src 'self' https: http:; style-src 'unsafe-inline'; "
        "script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}

STYLE = """
*{box-sizing:border-box}body{margin:0;background:#F4F4F2;color:#2D2D2D;
font:16px/1.5 -apple-system,'Segoe UI',Roboto,'Noto Sans',sans-serif}
main{max-width:480px;margin:0 auto;background:#fff;min-height:100vh}
.hero{height:190px;background:#E23744 center/cover}.body{padding:20px;display:grid;gap:12px}
.logo{font-weight:900;font-style:italic;font-size:26px;color:#E23744;letter-spacing:-.04em}
h1{font-size:25px;line-height:1.2;margin:0}p{margin:0}.muted{color:#6E6E6E;font-size:14px}
.bar{height:6px;background:#ECECEA;border-radius:3px;overflow:hidden}.bar i{display:block;height:100%;background:#E23744}
label{font-weight:600;font-size:14px;display:grid;gap:6px}
input{font:inherit;padding:13px;border:1px solid #E8E8E6;border-radius:12px;width:100%}
button,.btn{font-family:inherit;font-size:16px;font-weight:600;background:#E23744;color:#fff;border:0;border-radius:12px;padding:15px;
width:100%;text-align:center;text-decoration:none;display:block;cursor:pointer}
.btn.alt{background:#F4F4F2;color:#2D2D2D}.error{color:#C92A38;font-size:14px}[hidden]{display:none}
"""

SCRIPT = """
const code = document.body.dataset.code, api = document.body.dataset.api;
const $ = (id) => document.getElementById(id);
const show = (id) => document.querySelectorAll('[data-step]').forEach((el) => { el.hidden = el.id !== id; });
const fail = (text) => { $('error').textContent = text; };
let phone = '', token = '';
async function call(path, method, body) {
  const response = await fetch(api + path, {
    method, headers: {
      ...(body ? {'Content-Type': 'application/json'} : {}),
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
    }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || 'Something went wrong. Try again.');
  return data;
}
async function join() {
  await call('/pools/' + document.body.dataset.pool + '/join', 'POST');
  show('done');
}
$('phoneForm').addEventListener('submit', async (event) => {
  event.preventDefault(); fail('');
  phone = '+91' + $('phone').value.replace(/\\D/g, '');
  try { await call('/auth/request-otp', 'POST', {phone}); show('codeStep'); } catch (error) { fail(error.message); }
});
$('codeForm').addEventListener('submit', async (event) => {
  event.preventDefault(); fail('');
  try {
    const {access_token} = await call('/auth/verify-otp', 'POST', {phone, code: $('code').value.trim()});
    token = access_token;
    const me = await call('/me', 'GET');
    if (me.name) await join(); else show('nameStep');
  } catch (error) { fail(error.message); }
});
$('nameForm').addEventListener('submit', async (event) => {
  event.preventDefault(); fail('');
  try { await call('/me', 'PATCH', {name: $('name').value.trim()}); await join(); } catch (error) { fail(error.message); }
});
"""


def page(title: str, description: str, image: str | None, url: str, body: str, data: dict | None = None) -> str:
    tags = [
        f'<meta property="og:title" content="{escape(title)}">',
        f'<meta property="og:description" content="{escape(description)}">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Toli">',
        f'<meta property="og:url" content="{escape(url)}">',
    ]
    if image:
        tags.append(f'<meta property="og:image" content="{escape(image)}">')
    attributes = " ".join(f'data-{key}="{escape(str(value))}"' for key, value in (data or {}).items())
    script = f"<script>{SCRIPT}</script>" if data else ""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title><meta name="description" content="{escape(description)}">
{"".join(tags)}<style>{STYLE}</style></head><body {attributes}>{body}{script}</body></html>"""


def not_found(url: str) -> HTMLResponse:
    body = (
        '<main><div class="body"><div class="logo">toli</div><h1>This pool isn’t available</h1>'
        '<p class="muted">The link may be wrong, or the pool may have been deleted.</p></div></main>'
    )
    html = page("Pool not available", "This Toli link isn't available.", None, url, body)
    return HTMLResponse(html, status_code=404, headers=HEADERS)


@router.get("/p/{code}")
def pool_page(code: str, db: Db) -> HTMLResponse:
    base = settings.public_base_url.rstrip("/")
    url = f"{base}/p/{code}"
    row = db.execute(
        select(Pool, User.name).join(User, User.id == Pool.creator_id).where(Pool.share_code == code)
    ).first()
    if row is None:
        return not_found(url)
    pool, creator = row
    buyers = db.scalar(select(func.count()).where(Membership.pool_id == pool.id)) or 0
    stored = db.scalar(
        select(PoolFile.stored_name)
        .where(PoolFile.pool_id == pool.id, PoolFile.kind.in_((FileKind.cover, FileKind.photo)))
        .order_by(PoolFile.kind, PoolFile.id.desc())
        .limit(1)
    )
    image = f"{base}{API_PREFIX}/public/files/{stored}" if stored else None
    remaining = max(0, pool.target_size - buyers)
    title = f"Join {pool.title} on Toli"
    description = (
        f"{buyers} of {pool.target_size} buyers in {pool.city}. "
        "Go to sellers as a group. Free to join, no money involved."
    )
    percent = min(100, round(buyers / pool.target_size * 100))
    hero_style = f' style="background-image:url({json.dumps(image)})"' if image else ""
    can_join = pool.status != PoolStatus.closed
    message = f"Join {pool.title} on Toli: {url}"
    join_steps = f"""
<form data-step id="phoneForm"><div class="body" style="padding:0">
<label>Phone number<input id="phone" inputmode="numeric" autocomplete="tel" maxlength="10" pattern="[0-9]{{10}}" required placeholder="10-digit number"></label>
<button>I’m interested, join</button><p class="muted">Free to join. Other members only see your name.</p></div></form>
<div data-step id="codeStep" hidden><form id="codeForm" class="body" style="padding:0">
<label>Code sent to your phone<input id="code" inputmode="numeric" autocomplete="one-time-code" required></label>
<button>Verify and join</button></form></div>
<div data-step id="nameStep" hidden><form id="nameForm" class="body" style="padding:0">
<label>Your name<input id="name" autocomplete="name" maxlength="80" required></label>
<p class="muted">Members see this, never your number.</p><button>Join pool</button></form></div>
<div data-step id="done" hidden class="body" style="padding:0"><h1>You’re in</h1>
<p class="muted">Open Toli to chat with the group, or invite someone else.</p>
<a class="btn" href="toli://join/{escape(code)}">Open in the app</a>
<a class="btn alt" href="https://wa.me/?text={quote(message)}">Share on WhatsApp</a></div>
<p class="error" id="error" role="alert"></p>"""
    closed = '<p class="muted">This pool is closed and isn’t taking new buyers.</p>'
    status_line = "Group ready" if pool.status == PoolStatus.ready else f"{remaining} more to go"
    body = f"""<main><div class="hero"{hero_style}></div><div class="body">
<div class="logo">toli</div><h1>{escape(pool.title)}</h1>
<p class="muted">{escape(pool.city)}, started by {escape(creator or "a member")}</p>
<div class="bar"><i style="width:{percent}%"></i></div>
<p class="muted">{buyers} of {pool.target_size} joined, {status_line}</p>
{join_steps if can_join else closed}</div></main>"""
    data = {"code": code, "pool": pool.id, "api": API_PREFIX} if can_join else None
    return HTMLResponse(page(title, description, image, url, body, data), headers=HEADERS)
