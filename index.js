const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

function getData() {
  const file = path.join(__dirname, "data.json");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Home
app.get("/", (req, res) => {
  const data = getData();
  res.json({
    status: "online",
    name: "diablo-waifu-api",
    author: "protik",
    version: "1.0.0",
    total_categories: Object.keys(data.categories).length,
    endpoints: {
      list: "/category",
      random: "/category?name=asianwaifu",
      count: "/category/count"
    }
  });
});

// Category list OR random link by name
app.get("/category", (req, res) => {
  try {
    const data = getData();
    const name = (req.query.name || "").toLowerCase().trim();

    if (!name) {
      const list = Object.keys(data.categories).map((key) => ({
        name: key,
        count: (data.categories[key] || []).length
      }));
      return res.json({
        total: list.length,
        categories: list.map((c) => c.name),
        details: list
      });
    }

    const links = data.categories[name];
    if (!links) {
      return res.status(404).json({
        error: "Category not found",
        available: Object.keys(data.categories)
      });
    }

    if (!links.length) {
      return res.json({
        category: name,
        data: null,
        message: "No links in this category yet"
      });
    }

    const random = links[Math.floor(Math.random() * links.length)];
    return res.json({
      category: name,
      data: random,
      total_in_category: links.length
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Count per category
app.get("/category/count", (req, res) => {
  const data = getData();
  const counts = {};
  for (const [key, arr] of Object.entries(data.categories)) {
    counts[key] = arr.length;
  }
  res.json(counts);
});

app.listen(PORT, () => {
  console.log("diablo-waifu-api running on port " + PORT);
});
