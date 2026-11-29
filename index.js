const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const dns = require("dns");
const { Readable } = require("stream");

// কিছু হোস্টে IPv6 রুট ভাঙা থাকে; আপস্ট্রিম হোস্ট রিজলভ করার সময় IPv4 আগে চেষ্টা করি।
try { dns.setDefaultResultOrder("ipv4first"); } catch (_) {}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ==========================================
// ডেটা লোড (সার্ভার চালু হওয়ার সময় একবার)
// ==========================================
// গঠন: { "categories": { "asianwaifu": ["লিংক", ...], ... } }
let categories = {};
try {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "data.json"), "utf8"));
  categories = raw && typeof raw.categories === "object" && raw.categories ? raw.categories : {};
  console.log("✅ Data loaded:", Object.keys(categories).length, "categories");
} catch (err) {
  console.error("❌ Error loading data.json:", err.message);
}

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// নাম দিয়ে লিংকের অ্যারে আনে; ক্যাটাগরি না থাকলে null (constructor/__proto__ এর মতো নামেও নিরাপদ)
function getCategory(name) {
  if (!name || !has(categories, name) || !Array.isArray(categories[name])) return null;
  return categories[name];
}

const normName = (q) => String(q || "").toLowerCase().trim();

function pickRandomLinks(links, count) {
  const copy = [...new Set(links)];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

// ==========================================
// Home
// ==========================================
app.get("/", (req, res) => {
  const keys = Object.keys(categories);
  res.json({
    status: "online",
    name: "diablo-waifu-api",
    author: "protik",
    version: "1.1.0",
    total_categories: keys.length,
    total_links: keys.reduce((n, k) => n + (Array.isArray(categories[k]) ? categories[k].length : 0), 0),
    endpoints: {
      list: "/category",
      random_link: "/category?name=asianwaifu",
      all_links: "/category/list?name=asianwaifu",
      count: "/category/count",
      media_stream: "/media?name=asianwaifu"
    }
  });
});

// ==========================================
// Category list OR random link by name
// ==========================================
app.get("/category", (req, res) => {
  try {
    const name = normName(req.query.name);

    if (!name) {
      const list = Object.keys(categories).map((key) => ({
        name: key,
        count: Array.isArray(categories[key]) ? categories[key].length : 0
      }));
      return res.json({
        total: list.length,
        categories: list.map((c) => c.name),
        details: list
      });
    }

    const links = getCategory(name);
    if (!links) {
      return res.status(404).json({
        error: "Category not found",
        available: Object.keys(categories)
      });
    }

    if (!links.length) {
      return res.json({ category: name, data: null, message: "No links in this category yet" });
    }

    const random = links[Math.floor(Math.random() * links.length)];
    return res.json({ category: name, data: random, total_in_category: links.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ==========================================
// সব লিংকের তালিকা — বট (Railway) নিজে সরাসরি ডাউনলোড করবে
// ==========================================
// Catbox এই সার্ভারের (Render) আইপি ব্লক করে, তাই ফাইল এখান দিয়ে না এনে
// বট লিংক নিয়ে নিজের সার্ভার থেকে ডাউনলোড করে।
app.get("/category/list", (req, res) => {
  const name = normName(req.query.name);
  const links = getCategory(name);
  if (!links) {
    return res.status(404).json({ error: "Category not found", available: Object.keys(categories) });
  }
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json({ category: name, count: links.length, data: links });
});

// ==========================================
// Count per category
// ==========================================
app.get("/category/count", (req, res) => {
  const counts = {};
  for (const [key, arr] of Object.entries(categories)) {
    counts[key] = Array.isArray(arr) ? arr.length : 0;
  }
  res.json(counts);
});

// ==========================================
// /media — সার্ভার দিয়ে স্ট্রিম (পুরনো বট/কমান্ডের সামঞ্জস্যের জন্য)
// ==========================================
// MEDIA_MODE=proxy    (ডিফল্ট) সার্ভার দিয়ে স্ট্রিম; সব চেষ্টা ফেল করলে ক্লায়েন্টকে সরাসরি লিংকে রিডাইরেক্ট
// MEDIA_MODE=redirect কখনো প্রক্সি করে না, সবসময় রিডাইরেক্ট
const MEDIA_MODE = (process.env.MEDIA_MODE || "proxy").toLowerCase();
const MAX_ATTEMPTS = 3;
const UPSTREAM_TIMEOUT_MS = 15000;
const BASE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function upstreamHeaders(url, range) {
  const h = { "User-Agent": BASE_UA, "Accept": "image/*, video/*, */*" };
  try {
    if (new URL(url).hostname.endsWith("catbox.moe")) h["Referer"] = "https://catbox.moe/";
  } catch (_) {}
  if (range) h["Range"] = range; // ভিডিও সিক সাপোর্ট
  return h;
}

// Node-এর fetch শুধু "fetch failed" বলে; আসল কারণ err.cause এর ভেতরে থাকে।
function describeError(err) {
  if (err.name === "AbortError") return "timeout waiting for upstream";
  const c = err.cause;
  if (!c) return err.message;
  return `${err.message} [${c.code || c.name || "unknown"}${c.message ? ": " + c.message : ""}]`;
}

app.get("/media", async (req, res) => {
  const name = normName(req.query.name);
  const links = getCategory(name);
  if (!links) {
    return res.status(404).json({ error: "Category not found", available: Object.keys(categories) });
  }
  if (!links.length) return res.json({ category: name, data: null, message: "No links in this category yet" });

  const debug = req.query.debug === "1";
  const candidates = pickRandomLinks(links, MAX_ATTEMPTS);

  if (MEDIA_MODE === "redirect" && !debug) {
    res.setHeader("Cache-Control", "no-store");
    return res.redirect(302, candidates[0]);
  }

  const attempts = [];

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const upstream = await fetch(url, {
        headers: upstreamHeaders(url, req.headers.range),
        redirect: "follow",
        signal: controller.signal
      });
      clearTimeout(timer); // হেডার এসে গেছে; বডি স্ট্রিম যেন না কাটে

      const ct = String(upstream.headers.get("content-type") || "").toLowerCase();

      if (!upstream.ok || !upstream.body) {
        attempts.push({ url, error: `HTTP ${upstream.status}` });
        console.warn(`Upstream ${upstream.status}: ${url}`);
        try { await upstream.body?.cancel(); } catch (_) {}
        continue;
      }
      // Google Drive কোটা/ভাইরাস-স্ক্যান পেজ বা এরর পেজ HTML আসে — এটা মিডিয়া না
      if (ct.startsWith("text/html")) {
        attempts.push({ url, error: "HTML page returned (blocked / quota / confirm page)" });
        console.warn(`Upstream returned HTML: ${url}`);
        try { await upstream.body.cancel(); } catch (_) {}
        continue;
      }

      res.status(upstream.status); // 200 বা 206
      res.setHeader("Content-Type", ct || "application/octet-stream");
      for (const h of ["content-length", "content-range", "accept-ranges"]) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      res.setHeader("Cache-Control", "public, max-age=3600");

      // Node-এর fetch Web ReadableStream দেয় (.pipe নেই), তাই আগে কনভার্ট করতে হয়।
      const stream = Readable.fromWeb(upstream.body);
      stream.on("error", () => res.destroy());
      res.on("close", () => {
        controller.abort();
        stream.destroy();
      });
      stream.pipe(res);
      return;
    } catch (err) {
      clearTimeout(timer);
      const why = describeError(err);
      attempts.push({ url, error: why });
      console.warn(`Stream attempt failed: ${why} (${url})`);
    }
  }

  // সার্ভার আপস্ট্রিমে পৌঁছাতে পারেনি — ক্লায়েন্টকে নিজে চেষ্টা করতে দাও
  if (!debug) {
    res.setHeader("Cache-Control", "no-store");
    return res.redirect(302, candidates[0]);
  }
  res.status(502).json({ error: "Upstream error", attempts });
});

app.listen(PORT, () => {
  console.log("diablo-waifu-api running on port " + PORT);
});
