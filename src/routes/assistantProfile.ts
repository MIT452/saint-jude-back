// Profil du chatbot (une seule ligne) : lu par tout compte connecté,
// modifié uniquement par le Propriétaire / Administrateur.
// Monté dans server.ts derrière requireAuth.
import { Router } from "express";
import { pool } from "../db.js";
import { hasRole } from "../utils/authSession.js";
import type { SessionUser } from "../utils/authSession.js";

const router = Router();

const MAX = { name: 60, about: 500, welcome: 500, photo: 200_000 };
const PHOTO_RE = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

let ready: Promise<unknown> | null = null;
const ensureTable = () => {
  ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS assistant_profile (
         id integer PRIMARY KEY CHECK (id = 1),
         name text NOT NULL DEFAULT '',
         about text NOT NULL DEFAULT '',
         welcome text NOT NULL DEFAULT '',
         photo text NOT NULL DEFAULT '',
         updated_by text,
         updated_at timestamptz NOT NULL DEFAULT now()
       )`,
    )
    .catch((error) => {
      ready = null; // on réessaiera à la prochaine requête
      throw error;
    });
  return ready;
};

const EMPTY = { name: "", about: "", welcome: "", photo: "" };

router.get("/", async (_req, res) => {
  try {
    await ensureTable();
    const { rows } = await pool.query("SELECT name, about, welcome, photo FROM assistant_profile WHERE id = 1");
    res.json(rows[0] ?? EMPTY);
  } catch (error) {
    console.error("Lecture du profil du chatbot", error);
    res.status(500).json({ error: "Impossible de lire le profil de l'assistant." });
  }
});

router.put("/", async (req, res) => {
  const user = res.locals.sessionUser as SessionUser | undefined;
  if (!user || !hasRole(user, "Propriétaire", "Administrateur", "Admin")) {
    return res.status(403).json({ error: "Accès réservé au propriétaire et à l'administrateur." });
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = (key: keyof typeof MAX) => (typeof body[key] === "string" ? (body[key] as string).trim() : null);
  const name = text("name");
  const about = text("about");
  const welcome = text("welcome");
  const photo = text("photo");

  if (name === null || about === null || welcome === null || photo === null) {
    return res.status(400).json({ error: "Champs attendus : name, about, welcome, photo." });
  }
  if (name.length > MAX.name || about.length > MAX.about || welcome.length > MAX.welcome) {
    return res.status(400).json({ error: "Texte trop long (nom : 60, présentation et message : 500 caractères)." });
  }
  if (photo && (photo.length > MAX.photo || !PHOTO_RE.test(photo))) {
    return res.status(400).json({ error: "Photo invalide : JPG ou PNG, de petite taille." });
  }

  try {
    await ensureTable();
    await pool.query(
      `INSERT INTO assistant_profile (id, name, about, welcome, photo, updated_by, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, now())
       ON CONFLICT (id) DO UPDATE
       SET name = $1, about = $2, welcome = $3, photo = $4, updated_by = $5, updated_at = now()`,
      [name, about, welcome, photo, String(user.id)],
    );
    res.json({ name, about, welcome, photo });
  } catch (error) {
    console.error("Enregistrement du profil du chatbot", error);
    res.status(500).json({ error: "Impossible d'enregistrer le profil de l'assistant." });
  }
});

export default router;