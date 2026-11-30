import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import 'dotenv/config';
import { createServer } from 'http';

import { createCrudRouter } from './utils/crudRouter.js';
import { aiRouter } from './routes/ai.js';
import { analyticsRouter } from './routes/analytics.js';
import { dataAnalysisRouter } from './routes/dataAnalysis.js'; // AJOUT ANALYSE DES DONNEES 1/2
import aiCapabilitiesRouter from './routes/ai-capabilities.js';
import reservationAiRouter from './routes/reservations-ai.js';
import reservationListRouter from './routes/reservationList.js';
import { reservationAccessGuard } from './routes/reservationGuard.js';
import reservationStatusRouter from './routes/reservationStatus.js';
import { positionsRouter } from './routes/positions.js';
import { optimizationRouter } from './routes/optimization.js';
import routesRouter from './routes/routes.js';
import advancedAiRouter from './routes/advanced-ai.js';
import { initRealtime } from './realtime.js';
import { traceRequest } from './ai/observability.js';
import authRouter from './routes/auth.js';
import roleCodesRouter from './routes/roleCodes.js'; // AJOUT CODES RÔLES 1/2
import notificationSettingsRouter from './routes/notificationSettings.js';
import { requireAuth, requireRole, requireTrustedOrigin } from './utils/authSession.js';
import { pool } from './db.js';
import { checkCapacity } from './utils/capacityGuard.js'; // AJOUT 1/2
import { metricsMiddleware, metricsHandler } from './monitoring/metrics.js'; // AJOUT AIOPS 1/3
import { audit } from './audit/auditMiddleware.js'; // AJOUT AUDIT 1/3
import auditRouter from './routes/audit.js'; // AJOUT AUDIT 2/3
import { access } from './utils/accessPolicy.js'; // AJOUT DROITS
import { userGuard } from './utils/userGuard.js'; // AJOUT PROTECTION DES COMPTES 1/2
import accessRouter from './routes/access.js'; // AJOUT DROITS : /api/access/me
import assistantProfileRouter from './routes/assistantProfile.js'; // PROFIL CHATBOT 1/2
import boatsAvailableRouter from './routes/boatsAvailable.js'; // AJOUT BATEAUX LECTURE SEULE
import { whatsappWebhookRouter, saveRawBody, internalChatOnly } from './routes/whatsappWebhook.js'; // AJOUT WHATSAPP 1/4
import { legalRouter } from './routes/legal.js'; // AJOUT LEGAL 1/2

// Propriétaire et Administrateur ont les mêmes droits
const requireTopRole = requireRole('Propriétaire', 'Administrateur', 'Admin');

const app = express();

const PORT = process.env.PORT
  ? Number(process.env.PORT)
  : 3000;

const CORS_ORIGIN =
  process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const CORS_ORIGINS = CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);

/* =========================
   MIDDLEWARES
========================= */

// Render place un seul proxy devant l'application : on ne fait confiance qu'à ce saut.
// « true » laisserait un client choisir son IP via X-Forwarded-For et contourner la limite de connexions.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

// En-têtes de sécurité (nosniff, anti-framing, HSTS, pas de fuite du Referer, etc.)
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.disable('x-powered-by');

app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || CORS_ORIGINS.includes(origin));
    },
    credentials: true,
  })
);

// Webhook WhatsApp : le corps brut est conservé pour vérifier la signature de Meta.
// Doit rester AVANT express.json() global.
app.use('/webhooks/whatsapp', express.json({ limit: '1mb', verify: saveRawBody })); // AJOUT WHATSAPP 2/4

// Corps JSON : 1 Mo par défaut ; 15 Mo seulement pour l'assistant IA (voix, pièces jointes)
app.use('/api/ai', express.json({ limit: '15mb' }));
app.use('/api/ai-advanced', express.json({ limit: '15mb' }));
app.use('/api/ai-capabilities', express.json({ limit: '15mb' }));
app.use('/api/reservations/ai', express.json({ limit: '15mb' }));
app.use(express.json({ limit: '1mb' }));

app.use(traceRequest);

app.use(metricsMiddleware); // AJOUT AIOPS 2/3 : doit rester AVANT les routes

app.use(morgan('dev'));
app.use('/api', requireTrustedOrigin);

/* =========================
   HEALTH CHECK
========================= */

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'stjude-backend',
  });
});

app.get('/api/health/database', async (_req, res) => {
  try {
    await pool.query('SELECT id FROM "user" LIMIT 0');
    const host = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : '';
    res.json({ status: 'ok', provider: host.endsWith('.neon.tech') ? 'neon' : 'postgresql' });
  } catch {
    res.status(503).json({ status: 'error', provider: 'postgresql', error: 'Connexion à la base indisponible' });
  }
});

/* =========================
   MÉTRIQUES (AIOPS)
   Hors /api : pas soumis à requireTrustedOrigin.
   Protégée par METRICS_TOKEN (Bearer) dans metricsHandler.
========================= */

app.get('/metrics', metricsHandler); // AJOUT AIOPS 3/3

/* =========================
   PAGES LÉGALES (publiques, exigées par Meta)
   /confidentialite et /suppression-donnees
   Hors /api : aucune authentification requise.
========================= */

app.use(legalRouter); // AJOUT LEGAL 2/2

/* =========================
   WHATSAPP (webhook Meta)
   Hors /api : pas soumis à requireTrustedOrigin (Meta n'envoie pas d'Origin).
   Sécurisé par WHATSAPP_VERIFY_TOKEN (GET) et la signature META_APP_SECRET (POST).
   /internal/whatsapp-ai : appel interne du webhook vers /chat (boucle locale + secret).
========================= */

app.use('/webhooks/whatsapp', whatsappWebhookRouter); // AJOUT WHATSAPP 3/4
app.use('/internal/whatsapp-ai', internalChatOnly, aiRouter); // AJOUT WHATSAPP 4/4

/* Codes d'accès des rôles (Propriétaire et Administrateur, protégé dans le routeur).
   Doit rester AVANT '/api/auth'. */
app.use('/api/auth/role-codes', roleCodesRouter); // AJOUT CODES RÔLES 2/2

app.use('/api/auth', authRouter);
app.use('/api/notification-settings', requireAuth, notificationSettingsRouter);

/* =========================
   JOURNAL D'AUDIT (lecture, vérification, revue des alertes)
   Réservé au Propriétaire et à l'Administrateur.
========================= */

app.use('/api/audit', requireAuth, requireTopRole, auditRouter); // AJOUT AUDIT 3/3

/* =========================
   DROITS DU COMPTE CONNECTÉ
========================= */

app.use('/api/access', requireAuth, accessRouter);
app.use('/api/assistant-profile', requireAuth, assistantProfileRouter); // PROFIL CHATBOT 2/2

/* =========================
   GARDE-FOU DE CAPACITÉ
   Doit rester AVANT toutes les routes /api/reservations
========================= */

app.post('/api/reservations', requireAuth, checkCapacity); // AJOUT 2/2

/* =========================
   CRUD ROUTES
   Ordre : requireAuth -> audit(...) -> access(...) -> routeur.
   access(...) applique la matrice de src/utils/accessPolicy.ts
   (variable ACCESS_MODE : report par défaut, enforce pour bloquer).
========================= */

app.use(
  '/api/user',
  requireAuth,
  requireTopRole,
  audit('user'),
  userGuard, // AJOUT PROTECTION DES COMPTES 2/2 : après audit, avant le CRUD
  createCrudRouter({
    table: 'user',
    jsonFields: ['permissions'],
    omitFields: ['password'],
    hashFields: ['password'],
  })
);

app.use(
  '/api/goods',
  requireAuth,
  audit('goods'),
  access('goods'),
  createCrudRouter({
    table: 'goods',
    booleanFields: ['status'],
  })
);

app.use(
  '/api/reservations/ai',
  requireAuth,
  audit('reservations-ai'),
  reservationAiRouter
);

/*
 * CONTRÔLE D'ACCÈS DES RÉSERVATIONS
 * Doit rester AVANT reservationStatusRouter et la route générique ci-dessous :
 *  - admin : tout est autorisé ;
 *  - client : uniquement ses propres réservations, et seulement les annuler.
 * L'audit est placé ici pour couvrir aussi reservationStatusRouter et le CRUD.
 */
app.use('/api/reservations', requireAuth, audit('reservations'), reservationAccessGuard);

app.use(
  '/api/reservations',
  requireAuth,
  reservationStatusRouter
);

app.use(
  '/api/reservations',
  requireAuth,
  createCrudRouter({
    table: 'reservations',
    booleanFields: ['paymentStatus'],
  })
);

/*
 * Liste des réservations pour le tableau (format ReservationRecord) :
 * un client reçoit les siennes, l'admin reçoit tout (ou ?userId=...).
 */
app.use('/api/my-reservations', requireAuth, reservationListRouter);

app.use(
  '/api/trips',
  requireAuth,
  audit('trips'),
  access('trips'),
  createCrudRouter({
    table: 'trips',
  })
);

/*
 * Bateaux en lecture seule (champs publics) : accessible à tout compte connecté.
 * Doit rester AVANT '/api/boats', sinon access('boats') le bloque pour un client.
 */
app.use('/api/boats/available', requireAuth, boatsAvailableRouter);

app.use(
  '/api/boats',
  requireAuth,
  audit('boats'),
  access('boats'),
  createCrudRouter({
    table: 'boats',
    jsonFields: ['crew'],
  })
);

app.use(
  '/api/cashmovements',
  requireAuth,
  audit('cashmovements'),
  access('cashmovements'),
  createCrudRouter({
    table: 'cashmovements',
  })
);

app.use(
  '/api/fuelconsumptions',
  requireAuth,
  audit('fuelconsumptions'),
  access('fuelconsumptions'),
  createCrudRouter({
    table: 'fuelconsumptions',
  })
);

/* =========================
   INTELLIGENCE / GPS / ROUTING
========================= */

app.use('/api/ai', requireAuth, aiRouter);
app.use('/api/analytics', requireAuth, analyticsRouter);
app.use('/api/analytics', requireAuth, dataAnalysisRouter); // AJOUT ANALYSE DES DONNEES 2/2

app.use('/api/ai-capabilities', requireAuth, aiCapabilitiesRouter);

app.use('/api/ai-advanced', requireAuth, advancedAiRouter);
app.use('/api/positions', requireAuth, positionsRouter);

app.use('/api/optimization', requireAuth, optimizationRouter);

/*
 * OSRM / Routing
 *
 * POST /api/routes
 */
app.use('/api/routes', requireAuth, routesRouter);

/* =========================
   API 404
========================= */

app.use('/api', (_req, res) => {
  res.status(404).json({
    error: 'Route API introuvable',
  });
});

/* =========================
   HTTP + REALTIME
========================= */

const httpServer = createServer(app);

initRealtime(
  httpServer,
  CORS_ORIGINS
);

/* =========================
   START SERVER
========================= */

httpServer.listen(PORT, () => {
  console.log(
    `Backend Saint-Jude démarré sur le port ${PORT}`
  );

  console.log(
    `CORS autorisé pour : ${CORS_ORIGINS.join(', ')}`
  );

  console.log(
    `Routing OSRM disponible sur : http://localhost:${PORT}/api/routes`
  );
});