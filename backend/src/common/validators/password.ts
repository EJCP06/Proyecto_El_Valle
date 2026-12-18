/** Reglas de fortaleza de contraseña (igual que el backend Express). */
export function validarPassword(password: unknown): string[] {
  const errors: string[] = [];
  if (!password || typeof password !== 'string') {
    return ['La contraseña es requerida'];
  }
  if (password.length < 8) errors.push('Mínimo 8 caracteres');
  if (!/[A-Z]/.test(password)) errors.push('Al menos 1 letra mayúscula');
  if (!/[a-z]/.test(password)) errors.push('Al menos 1 letra minúscula');
  if (!/[0-9]/.test(password)) errors.push('Al menos 1 número');
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Al menos 1 carácter especial');
  }
  return errors;
}
