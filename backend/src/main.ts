import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { DatabaseService } from './common/database/database.service';

const ORIGENES_DEFECTO = [
  'http://localhost:4203',
  'http://localhost:3002',
  'http://127.0.0.1:4203',
];

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const httpAdapter = app.getHttpAdapter().getInstance();
  httpAdapter.disable('x-powered-by');
  const trustProxy = config.get<string>('TRUST_PROXY');
  if (trustProxy) {
    httpAdapter.set('trust proxy', trustProxy === 'true' ? 1 : Number(trustProxy) || trustProxy);
  }

  app.setGlobalPrefix('api', { exclude: ['health'] });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // CORS dinámico desde la tabla configuracion (ORIGENES_PERMITIDOS), refresco 60 s.
  const db = app.get(DatabaseService);
  let origenes = [...ORIGENES_DEFECTO];
  const cargarCORS = async () => {
    try {
      const res = await db.query("SELECT valor FROM configuracion WHERE clave = 'ORIGENES_PERMITIDOS'");
      const valor = res.rows[0]?.valor?.trim();
      origenes = valor
        ? valor.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [...ORIGENES_DEFECTO];
    } catch {
      /* usa defaults */
    }
  };
  await cargarCORS();
  setInterval(cargarCORS, 60 * 1000).unref();

  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || origenes.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-session-check'],
  });

  const entorno = config.get<string>('NODE_ENV') || 'development';
  if (entorno !== 'production' || config.get<string>('ENABLE_SWAGGER') === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('API Consejo Comunal El Valle')
      .setDescription('API REST del sistema de gestión comunal (NestJS)')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = parseInt(config.get<string>('PORT') || '3002', 10);
  await app.listen(port);
  console.log(`El Valle Backend Nest corriendo en http://localhost:${port}`);
}

bootstrap();
