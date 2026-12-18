/**
 * Extrae el mensaje de error de una respuesta HTTP del backend.
 * Si el backend devuelve un arreglo de mensajes (validación), los une.
 */
export function apiErrorMessage(err: unknown, fallback = 'No se pudo completar la operación.'): string {
  const message = (err as { error?: { message?: unknown } } | null | undefined)?.error?.message;
  if (Array.isArray(message)) {
    return message.filter(Boolean).join(', ') || fallback;
  }
  if (typeof message === 'string' && message.trim()) {
    return message;
  }
  return fallback;
}
