import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { SESSION_COOKIE } from './auth/auth.guard.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import type { AppConfig } from './config.js';

const SWAGGER_CDN_ORIGIN = 'https://cdn.jsdelivr.net';
/** Same version as the installed swagger-ui-dist. */
const SWAGGER_UI_CDN = `${SWAGGER_CDN_ORIGIN}/npm/swagger-ui-dist@5.36.0`;

/** Applies security, validation, error handling and Swagger to a newly created app. */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.useSecurityHeaders();
  // Behind Vercel/Render's proxy: trust X-Forwarded-For so rate limits apply per client, not per proxy.
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  const document = new DocumentBuilder()
    .setTitle('Mini Morning Brief API')
    .setDescription(
      'Fact-only pre-market brief for a watchlist of stocks. Sign in with POST /auth/register or /auth/login first: ' +
        'the session cookie is then sent automatically with "Try it out".',
    )
    .setVersion('1.0')
    .addCookieAuth(SESSION_COOKIE)
    .build();
  // Nest serves the OpenAPI document at /docs-json; the page at /docs is our own (see serveDocsPage).
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, document), { ui: false });
  serveDocsPage(app);
}

/**
 * The Swagger UI page. Serverless bundles don't include swagger-ui-dist's static files, so the
 * page loads a pinned copy from the CDN, then a start-up script served from here. Only /docs may
 * load scripts from the CDN; every other route keeps the strict default policy.
 */
function serveDocsPage(app: NestExpressApplication): void {
  const policy =
    `default-src 'self'; script-src 'self' ${SWAGGER_CDN_ORIGIN}; style-src 'self' 'unsafe-inline' ${SWAGGER_CDN_ORIGIN}; ` +
    "img-src 'self' data: https:; font-src 'self' data: https:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'";
  const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mini Morning Brief API</title>
  <link rel="stylesheet" href="${SWAGGER_UI_CDN}/swagger-ui.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${SWAGGER_UI_CDN}/swagger-ui-bundle.js"></script>
  <script src="/docs/init.js"></script>
</body>
</html>`;
  const init = `window.ui = SwaggerUIBundle({
  url: '/docs-json',
  dom_id: '#swagger-ui',
  withCredentials: true,
  persistAuthorization: true,
  deepLinking: true,
});`;

  const http = app.getHttpAdapter().getInstance();
  http.get(['/docs', '/docs/'], (_request: unknown, response: DocsResponse) => {
    response.setHeader('Content-Security-Policy', policy);
    response.type('html').send(page);
  });
  http.get('/docs/init.js', (_request: unknown, response: DocsResponse) => {
    response.type('application/javascript').send(init);
  });
}

interface DocsResponse {
  setHeader(name: string, value: string): void;
  type(type: string): DocsResponse;
  send(body: string): void;
}
