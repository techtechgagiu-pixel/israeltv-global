import { config } from './config';
import { logger } from './lib/logger';

/**
 * OpenTelemetry bootstrap. Enabled only when OTEL_EXPORTER_OTLP_ENDPOINT is
 * set and the optional OTel packages are installed (see DEPLOYMENT.md), to keep
 * the default footprint small.
 */
export async function startTelemetry() {
  if (!config.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  try {
    const mod = '@opentelemetry/sdk-node';
    const auto = '@opentelemetry/auto-instrumentations-node';
    const { NodeSDK } = (await import(mod)) as { NodeSDK: new (o: unknown) => { start(): void } };
    const { getNodeAutoInstrumentations } = (await import(auto)) as { getNodeAutoInstrumentations: () => unknown };
    new NodeSDK({ serviceName: 'israeltv-api', instrumentations: [getNodeAutoInstrumentations()] }).start();
    logger.info('OpenTelemetry started');
  } catch (e) {
    logger.warn({ err: e }, 'OTEL endpoint configured but OpenTelemetry packages are not installed');
  }
}
