const sql = require("mssql");

const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  server: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT),
  database: process.env.DB_NAME,
  options: {
    encrypt: false,
    trustServerCertificate: true
  }
};

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = process.env.PORT || 3000;
const CACHE_DIR = process.env.CACHE_DIR || "cache";

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR);
}

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const upload = multer({ dest: CACHE_DIR });

app.post("/register", upload.single("photo"), async (req, res) => {
  if (!req.body.inventory_name) {
    return res.status(400).send("Name is required");
  }

  try {
    await sql.query`
      INSERT INTO Inventory (InventoryName, Description, Photo)
      VALUES (${req.body.inventory_name}, ${req.body.description}, ${req.file ? req.file.filename : null})
    `;

    res.status(201).send("Item created");

  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get("/inventory", async (req, res) => {
  try {
    const result = await sql.query`SELECT * FROM Inventory`;
    res.json(result.recordset);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get("/inventory/:id", (req, res) => {
  const item = inventory.find(i => i.id == req.params.id);
  if (!item) return res.sendStatus(404);

  res.status(200).json({
    ...item,
    photo_link: item.photo ? `/inventory/${item.id}/photo` : null
  });
});

app.put("/inventory/:id", (req, res) => {
  const item = inventory.find(i => i.id == req.params.id);
  if (!item) return res.sendStatus(404);

  if (req.body.inventory_name)
    item.inventory_name = req.body.inventory_name;

  if (req.body.description)
    item.description = req.body.description;

  res.status(200).json(item);
});

app.get("/inventory/:id/photo", async (req, res) => {
  try {
    const pool = await sql.connect(dbConfig);

    const result = await pool.request()
      .input("id", sql.Int, req.params.id)
      .query("SELECT Photo FROM Inventory WHERE Id = @id");

    if (result.recordset.length === 0) {
      return res.sendStatus(404);
    }

    const photo = result.recordset[0].Photo;

    if (!photo) {
      return res.sendStatus(404);
    }

    const absolutePath = path.join(__dirname, process.env.CACHE_DIR, photo);

    if (!fs.existsSync(absolutePath)) {
      return res.sendStatus(404);
    }

    res.setHeader("Content-Type", "image/jpeg");
    res.sendFile(absolutePath);

  } catch (err) {
    console.error(err);
    res.sendStatus(500);
  }
});

app.put("/inventory/:id/photo", upload.single("photo"), (req, res) => {
  const item = inventory.find(i => i.id == req.params.id);
  if (!item) return res.sendStatus(404);

  if (req.file) {
    item.photo = req.file.filename;
  }

  res.status(200).json(item);
});

app.delete("/inventory/:id", (req, res) => {
  const index = inventory.findIndex(i => i.id == req.params.id);
  if (index === -1) return res.sendStatus(404);

  inventory.splice(index, 1);
  res.sendStatus(200);
});

app.get("/RegisterForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "RegisterForm.html"));
});

app.get("/SearchForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "SearchForm.html"));
});

app.post("/search", (req, res) => {
  const item = inventory.find(i => i.id == req.body.id);
  if (!item) return res.sendStatus(404);

  let result = { ...item };

  if (req.body.has_photo) {
    result.photo_link = `/inventory/${item.id}/photo`;
  }

  res.status(200).json(result);
});

app.use((req, res) => {
  res.sendStatus(405);
});

async function connectWithRetry() {
  const maxRetries = 10;
  let retries = 0;

  while (retries < maxRetries) {
    try {
      await sql.connect(dbConfig);
      console.log("Connected to MSSQL");
      return;
    } catch (err) {
      retries++;
      console.log(`DB not ready. Retry ${retries}/${maxRetries}...`);
      await new Promise(res => setTimeout(res, 3000));
    }
  }

  throw new Error("Could not connect to database after retries");
}

async function startServer() {
  try {
    await connectWithRetry();

    app.listen(PORT, HOST, () => {
      console.log(`Server running at http://${HOST}:${PORT}`);
    });

  } catch (err) {
    console.error(err);
  }
}


startServer();

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});