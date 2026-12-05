"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import { isRole, ROLE_LABELS, ROLES, type Role } from "@/shared/security/roles";
import type { UserListItem } from "../domain/user";

async function callApi<T>(
  url: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);

  if (response.status === 401)
    throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
  if (!response.ok)
    throw new Error(data?.message ?? "No se pudo completar la operación.");
  return data as T;
}

const roleLabel = (code: string) => (isRole(code) ? ROLE_LABELS[code] : code);

const formatDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-PE", {
        timeZone: "America/Lima",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Nunca";

interface CreateDialogProps {
  onClose: () => void;
  onCreated: () => void;
}

function CreateUserDialog({ onClose, onCreated }: CreateDialogProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setSaving(true);
    setError("");
    try {
      await callApi("/api/users", "POST", { fullName, email, password, role });
      onCreated();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Nuevo usuario</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Nombre completo"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
          <TextField
            label="Correo"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label="Contraseña"
            type="password"
            autoComplete="new-password"
            helperText="Mínimo 8 caracteres"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <TextField
            select
            label="Rol"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {ROLES.map((code) => (
              <MenuItem key={code} value={code}>
                {ROLE_LABELS[code]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          onClick={submit}
          disabled={saving || !fullName.trim() || !email.trim() || !password}
        >
          Crear usuario
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface PasswordDialogProps {
  user: UserListItem;
  onClose: () => void;
  onChanged: () => void;
}

function PasswordDialog({ user, onClose, onChanged }: PasswordDialogProps) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setSaving(true);
    setError("");
    try {
      await callApi(`/api/users/${user.id}`, "PATCH", {
        action: "resetPassword",
        password,
      });
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Cambiar contraseña</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography color="text.secondary">
            {user.fullName} ({user.email})
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Contraseña nueva"
            type="password"
            autoComplete="new-password"
            helperText="Mínimo 8 caracteres"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          onClick={submit}
          disabled={saving || !password}
        >
          Guardar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function UsersPanel({
  currentUserId,
}: {
  currentUserId: number;
}) {
  const [users, setUsers] = useState<UserListItem[] | null>(null); // null = cargando
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [passwordUser, setPasswordUser] = useState<UserListItem | null>(null);

  // Se vuelve a consultar cada vez que cambia reload
  useEffect(() => {
    let active = true;
    callApi<UserListItem[]>("/api/users", "GET")
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((e: Error) => {
        if (active) {
          setError(e.message);
          setUsers((current) => current ?? []);
        }
      });
    return () => {
      active = false;
    };
  }, [reload]);

  async function runAction(user: UserListItem, body: object, success: string) {
    setBusyId(user.id);
    setNotice("");
    setError("");
    try {
      await callApi(`/api/users/${user.id}`, "PATCH", body);
      setNotice(success);
      setReload((value) => value + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Stack
        direction="row"
        sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}
      >
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          Usuarios
        </Typography>
        <Button
          variant="contained"
          startIcon={<PersonAddIcon />}
          onClick={() => setCreating(true)}
        >
          Nuevo usuario
        </Button>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Crea usuarios, cambia contraseñas y activa o desactiva el acceso.
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}

      <Paper elevation={2} sx={{ borderRadius: 3 }}>
        {users === null ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Nombre</TableCell>
                  <TableCell>Correo</TableCell>
                  <TableCell>Rol</TableCell>
                  <TableCell>Estado</TableCell>
                  <TableCell>Último acceso</TableCell>
                  <TableCell align="right">Acciones</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map((user) => {
                  const isSelf = user.id === currentUserId;
                  const busy = busyId === user.id;

                  return (
                    <TableRow key={user.id} hover>
                      <TableCell>
                        {user.fullName}
                        {isSelf ? " (tú)" : ""}
                      </TableCell>
                      <TableCell>{user.email}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={roleLabel(user.role)}
                        />
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5}>
                          <Chip
                            size="small"
                            label={user.isActive ? "Activo" : "Inactivo"}
                            color={user.isActive ? "success" : "default"}
                          />
                          {user.isLocked && (
                            <Chip
                              size="small"
                              label="Bloqueado"
                              color="warning"
                            />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>{formatDate(user.lastLoginAt)}</TableCell>
                      <TableCell align="right">
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{ justifyContent: "flex-end" }}
                        >
                          <Button
                            size="small"
                            disabled={busy}
                            onClick={() => setPasswordUser(user)}
                          >
                            Contraseña
                          </Button>
                          {user.isLocked && (
                            <Button
                              size="small"
                              disabled={busy}
                              onClick={() =>
                                runAction(
                                  user,
                                  { action: "unlock" },
                                  "Usuario desbloqueado.",
                                )
                              }
                            >
                              Desbloquear
                            </Button>
                          )}
                          <Button
                            size="small"
                            disabled={busy || (isSelf && user.isActive)}
                            color={user.isActive ? "error" : "primary"}
                            onClick={() =>
                              runAction(
                                user,
                                {
                                  action: "setActive",
                                  isActive: !user.isActive,
                                },
                                user.isActive
                                  ? "Usuario desactivado."
                                  : "Usuario activado.",
                              )
                            }
                          >
                            {user.isActive ? "Desactivar" : "Activar"}
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {creating && (
        <CreateUserDialog
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setNotice("Usuario creado.");
            setError("");
            setReload((value) => value + 1);
          }}
        />
      )}
      {passwordUser && (
        <PasswordDialog
          user={passwordUser}
          onClose={() => setPasswordUser(null)}
          onChanged={() => {
            setPasswordUser(null);
            setNotice("Contraseña actualizada.");
            setError("");
            setReload((value) => value + 1);
          }}
        />
      )}
    </>
  );
}
