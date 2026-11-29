# diablo-waifu-api

Category-based media API by **protik** for Facebook bots (DI-ABLO).

## Endpoints

| Method | URL | Description |
|--------|-----|-------------|
| GET | `/` | API status |
| GET | `/category` | List all categories |
| GET | `/category?name=asianwaifu` | One random link from a category |
| GET | `/category/list?name=asianwaifu` | **All links** of a category (the bot downloads files itself) |
| GET | `/category/count` | Count per category |
| GET | `/media?name=asianwaifu` | Stream a random file through the server (legacy; falls back to a 302 redirect) |

Add `&debug=1` to `/media` to see the real upstream error for each attempt.

## Categories (v1.1)

- `asianwaifu` — images
- `sweetwaifu` — videos
- `deshiwaifu` — Google Drive links
- `girlwaifu` — videos

## Why the bot downloads files itself

Catbox blocks requests coming from Render's IP addresses. So the API only hands out **links**
(`/category/list`), and the bot (hosted elsewhere) downloads the file directly.
`/media` is kept for older bots; if the server cannot reach the file it redirects (302) the client to the link.

Environment variable (optional): `MEDIA_MODE=redirect` makes `/media` always redirect and never proxy.

## Local run

```bash
npm install
npm start
```

Open: `http://localhost:3000/category`

## Example response

```json
{
  "category": "asianwaifu",
  "count": 236,
  "data": ["https://files.catbox.moe/....jpg", "..."]
}
```

## Add more links later

Edit `data.json` → push to GitHub → redeploy.

Author: **protik**
