# diablo-waifu-api

Category-based media API by **protik** for Facebook bots (DI-ABLO).

## Endpoints

| Method | URL | Description |
|--------|-----|-------------|
| GET | `/` | API status |
| GET | `/category` | List all categories |
| GET | `/category?name=asianwaifu` | Random link from category |
| GET | `/category/count` | Count per category |

## Categories (v1.0)

- `asianwaifu` — images
- `sweetwaifu` — videos
- `deshiwaifu` — Google Drive links
- `girlwaifu` — videos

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
  "data": "https://files.catbox.moe/....jpg",
  "total_in_category": 236
}
```

## Add more links later

Edit `data.json` → push to GitHub → redeploy.

Author: **protik**
