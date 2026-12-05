import { z } from "zod";
import { ROLES } from "@/shared/security/roles";

// bcrypt solo considera los primeros 72 caracteres de la contraseña
const passwordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres")
  .max(72, "La contraseña no puede pasar de 72 caracteres");

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresa el nombre completo").max(120),
  email: z.string().trim().toLowerCase().email("Correo inválido").max(160),
  password: passwordSchema,
  role: z.enum(ROLES),
});

// Una sola acción por petición
export const userActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setActive"), isActive: z.boolean() }),
  z.object({ action: z.literal("resetPassword"), password: passwordSchema }),
  z.object({ action: z.literal("unlock") }),
]);

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UserAction = z.infer<typeof userActionSchema>;

export interface UserListItem {
  id: number;
  fullName: string;
  email: string;
  role: string; // código del rol: admin | employee
  isActive: boolean;
  isLocked: boolean; // bloqueado por intentos fallidos
  lastLoginAt: string | null;
  createdAt: string;
}

export class UserError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "UserError";
  }
}
