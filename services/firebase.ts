import { initializeApp, getApps } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  linkWithPopup,
  reauthenticateWithPopup,
  GoogleAuthProvider, 
  signOut, 
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  deleteUser,
  User 
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  getDoc, 
  getDocFromServer, 
  setDoc, 
  deleteDoc, 
  collection, 
  getDocs,
  query,
  orderBy,
  where
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const ADMIN_EMAIL = 'lavozdelosmuertos@gmail.com';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test initial connection as required by Firestore integration skill
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export interface UserProfile {
  id: string;
  email: string;
  authEmail?: string;
  displayName: string;
  role?: string;
  authProvider?: string;
  createdAt: string;
}

export const checkIsAdmin = (user: User | null): boolean => {
  if (!user || !user.email) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
};

export const normalizeUsername = (name: string): string => {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
};

export const stripRecoverySuffix = (email: string): string => {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return trimmed;
  const local = trimmed.slice(0, atIdx).replace(/\+pw\d+$/i, '');
  const domain = trimmed.slice(atIdx + 1);
  return `${local}@${domain}`;
};

export const normalizeEmailLookupKey = (email: string): string => {
  const clean = stripRecoverySuffix(email);
  const encoded = clean.replace(/@/g, '_at_').replace(/[^a-z0-9_-]/g, '_');
  return `email__${encoded}`.slice(0, 120);
};

export const resolveEmailFromIdentifier = async (identifier: string): Promise<string> => {
  const trimmed = identifier.trim();
  if (!trimmed) {
    throw new Error('Introduce un nombre de usuario o correo electrónico.');
  }

  // Atajo para el administrador
  if (
    trimmed.toLowerCase() === 'lavozdelosmuertos' ||
    trimmed.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  ) {
    return ADMIN_EMAIL;
  }

  // Si contiene @, comprobar si existe un alias de recuperación asignado por el profesor
  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.toLowerCase();
    try {
      const aliasDoc = await getDoc(doc(db, 'usernames', normalizeEmailLookupKey(cleanEmail)));
      if (aliasDoc.exists()) {
        const data = aliasDoc.data();
        if (data?.authEmail || data?.email) {
          return (data.authEmail || data.email).toLowerCase();
        }
      }
    } catch (err) {
      console.warn('Error al consultar alias de correo en Firestore:', err);
    }
    return cleanEmail;
  }

  const usernameKey = normalizeUsername(trimmed);
  if (!usernameKey) {
    throw new Error('El nombre de usuario no es válido.');
  }

  try {
    const userDoc = await getDoc(doc(db, 'usernames', usernameKey));
    if (userDoc.exists()) {
      const data = userDoc.data();
      if (data?.authEmail || data?.email) {
        return (data.authEmail || data.email).toLowerCase();
      }
    }
  } catch (err) {
    console.warn('Error al consultar nombre de usuario en Firestore:', err);
  }

  throw new Error(`No se encontró ninguna cuenta asociada al usuario "${trimmed}". Comprueba que esté bien escrito o introduce tu correo.`);
};

export const syncUserProfile = async (
  user: User,
  customName?: string,
  overrides?: { visibleEmail?: string; authProvider?: string }
) => {
  const userDocRef = doc(db, 'users', user.uid);
  const isAdmin = checkIsAdmin(user);
  const authEmail = (user.email || '').trim().toLowerCase();

  let existingData: Partial<UserProfile> | null = null;
  if (!overrides?.visibleEmail) {
    try {
      const existingSnap = await getDoc(userDocRef);
      if (existingSnap.exists()) {
        existingData = existingSnap.data() as Partial<UserProfile>;
      }
    } catch {
      // Ignorar si aún no existe el documento
    }
  }

  const visibleEmail = (
    overrides?.visibleEmail ||
    existingData?.email ||
    stripRecoverySuffix(authEmail)
  ).trim().toLowerCase();

  const displayName = customName || user.displayName || existingData?.displayName || visibleEmail.split('@')[0] || 'Autor';
  const authProvider =
    overrides?.authProvider ||
    existingData?.authProvider ||
    (user.providerData?.some(p => p.providerId === 'google.com') ? 'google' : 'password');
  const createdAt = existingData?.createdAt || new Date().toISOString();

  await setDoc(userDocRef, {
    id: user.uid,
    email: visibleEmail,
    authEmail: authEmail || visibleEmail,
    displayName,
    role: isAdmin ? 'admin' : 'author',
    authProvider,
    createdAt
  }, { merge: true });

  // Mapear nombre de usuario, prefijo y correo visible en 'usernames' para login rápido
  if (visibleEmail) {
    const keys = new Set<string>();
    const keyFromDisplay = normalizeUsername(displayName);
    if (keyFromDisplay && keyFromDisplay.length >= 2) keys.add(keyFromDisplay);

    const emailPrefix = visibleEmail.split('@')[0];
    const keyFromEmail = normalizeUsername(emailPrefix);
    if (keyFromEmail && keyFromEmail.length >= 2) keys.add(keyFromEmail);

    keys.add(normalizeEmailLookupKey(visibleEmail));

    for (const k of keys) {
      try {
        await setDoc(doc(db, 'usernames', k), {
          username: displayName,
          email: visibleEmail,
          authEmail: authEmail || visibleEmail,
          uid: user.uid,
          createdAt
        }, { merge: true });
      } catch (mapErr) {
        console.warn(`No se pudo sincronizar mapeo de usuario "${k}":`, mapErr);
      }
    }
  }
};

// Registro directo con email, nombre de usuario y contraseña
export const registerWithEmailPassword = async (email: string, pass: string, username: string): Promise<User> => {
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedUsername = username.trim() || trimmedEmail.split('@')[0];
  const userKey = normalizeUsername(trimmedUsername);

  // Comprobar si el nombre de usuario ya está reservado por otra persona
  if (userKey && userKey.length >= 2) {
    try {
      const existing = await getDoc(doc(db, 'usernames', userKey));
      if (existing.exists()) {
        const existingData = existing.data();
        if (existingData?.email && existingData.email.toLowerCase() !== trimmedEmail) {
          throw new Error(`El nombre de usuario "${trimmedUsername}" ya está registrado por otro autor. Elige otro nombre.`);
        }
      }
    } catch (checkErr: any) {
      if (checkErr.message?.includes('ya está registrado')) {
        throw checkErr;
      }
    }
  }

  // Comprobar si el correo visible ya está asociado a una cuenta reasignada
  try {
    const existingAlias = await getDoc(doc(db, 'usernames', normalizeEmailLookupKey(trimmedEmail)));
    if (existingAlias.exists()) {
      throw new Error('Ya existe una cuenta registrada con este correo. Inicia sesión o pide al profesor una nueva contraseña.');
    }
  } catch (aliasErr: any) {
    if (aliasErr.message?.includes('Ya existe una cuenta')) {
      throw aliasErr;
    }
  }

  const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, pass);
  const user = cred.user;
  if (trimmedUsername) {
    await updateProfile(user, { displayName: trimmedUsername });
  }
  await syncUserProfile(user, trimmedUsername, { visibleEmail: trimmedEmail, authProvider: 'password' });
  return user;
};

// Inicio de sesión permitiendo tanto nombre de usuario como correo electrónico
export const loginWithEmailOrUsername = async (identifier: string, pass: string): Promise<User> => {
  const authEmail = await resolveEmailFromIdentifier(identifier);
  const cred = await signInWithEmailAndPassword(auth, authEmail.trim(), pass);
  await syncUserProfile(cred.user);
  return cred.user;
};

// Compatibilidad hacia atrás
export const loginWithEmailPassword = loginWithEmailOrUsername;

// Recuperación de contraseña admitiendo nombre de usuario o correo electrónico
export const recoverPassword = async (identifier: string): Promise<string> => {
  const authEmail = await resolveEmailFromIdentifier(identifier);
  await sendPasswordResetEmail(auth, authEmail.trim());
  return stripRecoverySuffix(authEmail);
};

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
];

// Token de acceso OAuth en memoria (nunca en localStorage ni sessionStorage)
let cachedDriveAccessToken: string | null = null;

export const getDriveAccessToken = (): string | null => cachedDriveAccessToken;

export const clearDriveAccessToken = () => {
  cachedDriveAccessToken = null;
};

// Inicio de sesión con Google
export const loginWithGoogle = async (): Promise<User> => {
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      // No asumimos que tenga el scope de Drive a menos que se solicite explícitamente
    }
    const user = result.user;
    await syncUserProfile(user);
    return user;
  } catch (error) {
    console.error('Google Sign-in failed', error);
    throw error;
  }
};

// Conectar Google Drive con permiso mínimo (drive.file) para almacenar imágenes personales
export const connectGoogleDrive = async (): Promise<{ user: User; accessToken: string }> => {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach(scope => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: 'consent select_account'
  });

  try {
    let result;
    const current = auth.currentUser;
    if (!current) {
      result = await signInWithPopup(auth, provider);
    } else {
      const hasGoogleProvider = current.providerData.some(p => p.providerId === 'google.com');
      if (hasGoogleProvider) {
        result = await reauthenticateWithPopup(current, provider);
      } else {
        try {
          result = await linkWithPopup(current, provider);
        } catch (linkErr: any) {
          if (linkErr?.code === 'auth/provider-already-linked') {
            result = await reauthenticateWithPopup(current, provider);
          } else if (linkErr?.code === 'auth/credential-already-in-use') {
            throw new Error('Esta cuenta de Google ya está asociada a otro usuario registrado. Inicia sesión directamente con esa cuenta de Google o elige otra cuenta de Google.');
          } else {
            throw linkErr;
          }
        }
      }
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se pudo obtener el permiso de acceso para Google Drive. Inténtalo de nuevo.');
    }

    cachedDriveAccessToken = credential.accessToken;
    await syncUserProfile(result.user);
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    console.error('Error al conectar Google Drive:', error);
    throw error;
  }
};

export const logout = async () => {
  cachedDriveAccessToken = null;
  await signOut(auth);
};

export interface CloudProjectRecord {
  id: string;
  name: string;
  mode: 'pages' | 'paragraphs';
  ownerId: string;
  authorName?: string;
  createdAt: string;
  lastModified: string;
  projectData: string;
}

export const saveCloudProject = async (
  userId: string, 
  project: {
    id: string;
    name: string;
    mode: 'pages' | 'paragraphs';
    authorName?: string;
    projectData: any;
  }
): Promise<void> => {
  const path = `users/${userId}/projects/${project.id}`;
  try {
    const serialized = JSON.stringify(project.projectData);
    const docRef = doc(db, 'users', userId, 'projects', project.id);
    const payload: CloudProjectRecord = {
      id: project.id,
      name: project.name || 'Sin título',
      mode: project.mode || 'pages',
      ownerId: userId,
      authorName: project.authorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Autor',
      createdAt: new Date().toISOString(),
      lastModified: new Date().toISOString(),
      projectData: serialized
    };
    await setDoc(docRef, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
};

export const listCloudProjects = async (userId: string): Promise<CloudProjectRecord[]> => {
  const path = `users/${userId}/projects`;
  try {
    const colRef = collection(db, 'users', userId, 'projects');
    const q = query(colRef, orderBy('lastModified', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(d => d.data() as CloudProjectRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
};

export const deleteCloudProject = async (userId: string, projectId: string): Promise<void> => {
  const path = `users/${userId}/projects/${projectId}`;
  try {
    const docRef = doc(db, 'users', userId, 'projects', projectId);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
};

// Eliminación de cuenta por parte del propio usuario (cumplimiento RGPD - Derecho al olvido)
export const deleteUserAccountAndData = async (userId: string): Promise<void> => {
  const projects = await listCloudProjects(userId);
  for (const p of projects) {
    await deleteDoc(doc(db, 'users', userId, 'projects', p.id));
  }
  await deleteDoc(doc(db, 'users', userId));
  if (auth.currentUser && auth.currentUser.uid === userId) {
    await deleteUser(auth.currentUser);
  }
};

// ==================== PANEL DE ADMINISTRACIÓN ====================
// Listar todos los usuarios registrados (solo accesible por lavozdelosmuertos@gmail.com)
export const adminListAllUsers = async (): Promise<UserProfile[]> => {
  const path = 'users';
  try {
    const colRef = collection(db, 'users');
    const snapshot = await getDocs(colRef);
    const users = snapshot.docs.map(d => d.data() as UserProfile);

    // Si el usuario actual es admin y su perfil aún no existía en /users, sincronizarlo y añadirlo
    if (auth.currentUser && !users.some(u => u.id === auth.currentUser?.uid)) {
      try {
        await syncUserProfile(auth.currentUser);
        users.unshift({
          id: auth.currentUser.uid,
          email: auth.currentUser.email || '',
          displayName: auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Administrador',
          role: 'admin',
          createdAt: new Date().toISOString()
        });
      } catch (syncErr) {
        console.warn('Auto-sync admin user profile warning:', syncErr);
      }
    }

    return users;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
};

// Listar proyectos de un usuario específico para moderación/seguridad
export const adminListUserProjects = async (targetUserId: string): Promise<CloudProjectRecord[]> => {
  const path = `users/${targetUserId}/projects`;
  try {
    const colRef = collection(db, 'users', targetUserId, 'projects');
    const snapshot = await getDocs(colRef);
    return snapshot.docs.map(d => d.data() as CloudProjectRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
};

// Eliminar contenido/proyecto de cualquier usuario (medida de seguridad)
export const adminDeleteProject = async (targetUserId: string, projectId: string): Promise<void> => {
  const path = `users/${targetUserId}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', targetUserId, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
};

// Eliminar cuenta y datos de un usuario (medida de seguridad y normativa de protección de datos)
export const adminDeleteUserAccount = async (targetUserId: string): Promise<void> => {
  const path = `users/${targetUserId}`;
  try {
    // 1. Borrar todos los proyectos asociados del usuario
    const projects = await adminListUserProjects(targetUserId);
    for (const p of projects) {
      await deleteDoc(doc(db, 'users', targetUserId, 'projects', p.id));
    }
    // 2. Borrar el perfil en Firestore
    await deleteDoc(doc(db, 'users', targetUserId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
};

// Enviar enlace de restablecimiento por correo como administrador
export const adminSendPasswordReset = async (targetEmail: string): Promise<void> => {
  if (!checkIsAdmin(auth.currentUser)) {
    throw new Error('Solo el administrador autorizado (lavozdelosmuertos@gmail.com) puede solicitar el restablecimiento de contraseñas de otros usuarios.');
  }
  const email = targetEmail.trim();
  if (!email) {
    throw new Error('El usuario no posee una dirección de correo electrónico válida.');
  }
  await sendPasswordResetEmail(auth, email);
};

// Instancia secundaria aislada para operaciones de administrador sin cerrar su propia sesión
const getAdminHelperFirebase = () => {
  const existingApp = getApps().find(a => a.name === 'admin-helper');
  const helperApp = existingApp || initializeApp(firebaseConfig, 'admin-helper');
  const helperAuth = getAuth(helperApp);
  const helperDb = firestoreDatabaseId
    ? getFirestore(helperApp, firestoreDatabaseId)
    : getFirestore(helperApp);
  return { helperAuth, helperDb };
};

// Crear cuenta de alumno directamente desde el panel de administración (sin cerrar sesión del profesor)
export const adminCreateStudentAccount = async (params: {
  username: string;
  email: string;
  password: string;
}): Promise<UserProfile> => {
  if (!checkIsAdmin(auth.currentUser)) {
    throw new Error('Solo el administrador autorizado puede crear cuentas desde este panel.');
  }

  const trimmedUsername = params.username.trim();
  const trimmedEmail = params.email.trim().toLowerCase();
  const trimmedPass = params.password.trim();

  if (trimmedUsername.length < 2) {
    throw new Error('El nombre de usuario debe tener al menos 2 caracteres.');
  }
  if (!trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
    throw new Error('Introduce un correo con formato válido (por ejemplo: lucas@clase.es).');
  }
  if (trimmedPass.length < 6) {
    throw new Error('La contraseña debe tener al menos 6 caracteres para ser válida en Firebase.');
  }

  const userKey = normalizeUsername(trimmedUsername);
  if (userKey && userKey.length >= 2) {
    const existing = await getDoc(doc(db, 'usernames', userKey));
    if (existing.exists()) {
      throw new Error(`El nombre de usuario "${trimmedUsername}" ya está en uso. Elige otro distinto.`);
    }
  }

  const emailLookupKey = normalizeEmailLookupKey(trimmedEmail);
  const existingEmailAlias = await getDoc(doc(db, 'usernames', emailLookupKey));
  if (existingEmailAlias.exists()) {
    throw new Error(`Ya existe una cuenta registrada con el correo "${trimmedEmail}".`);
  }

  const { helperAuth, helperDb } = getAdminHelperFirebase();
  try {
    const cred = await createUserWithEmailAndPassword(helperAuth, trimmedEmail, trimmedPass);
    const newUser = cred.user;
    await updateProfile(newUser, { displayName: trimmedUsername });

    const createdAt = new Date().toISOString();
    const profile: UserProfile = {
      id: newUser.uid,
      email: trimmedEmail,
      authEmail: trimmedEmail,
      displayName: trimmedUsername,
      role: 'author',
      authProvider: 'password',
      createdAt,
    };

    await setDoc(doc(helperDb, 'users', newUser.uid), profile);

    if (userKey && userKey.length >= 2) {
      await setDoc(doc(helperDb, 'usernames', userKey), {
        username: trimmedUsername,
        email: trimmedEmail,
        authEmail: trimmedEmail,
        uid: newUser.uid,
        createdAt,
      }, { merge: true });
    }

    await setDoc(doc(helperDb, 'usernames', emailLookupKey), {
      username: trimmedUsername,
      email: trimmedEmail,
      authEmail: trimmedEmail,
      uid: newUser.uid,
      createdAt,
    }, { merge: true });

    const emailPrefixKey = normalizeUsername(trimmedEmail.split('@')[0]);
    if (emailPrefixKey && emailPrefixKey.length >= 2 && emailPrefixKey !== userKey) {
      try {
        const existingPrefix = await getDoc(doc(db, 'usernames', emailPrefixKey));
        if (!existingPrefix.exists()) {
          await setDoc(doc(helperDb, 'usernames', emailPrefixKey), {
            username: trimmedUsername,
            email: trimmedEmail,
            authEmail: trimmedEmail,
            uid: newUser.uid,
            createdAt,
          });
        }
      } catch {
        // Ignorar si el prefijo ya pertenece a otro usuario
      }
    }

    return profile;
  } catch (err: any) {
    if (err?.code === 'auth/email-already-in-use') {
      throw new Error(`El correo "${trimmedEmail}" ya está registrado en Firebase. Usa otro correo de clase o asigna una nueva contraseña al alumno existente.`);
    }
    if (err?.code === 'auth/invalid-email') {
      throw new Error('El formato del correo electrónico no es válido.');
    }
    throw err;
  } finally {
    await signOut(helperAuth).catch(() => {});
  }
};

// Asignar realmente una nueva contraseña a la cuenta de un alumno (conservando usuario, correo visible e historias)
export const adminAssignStudentPassword = async (
  targetUser: UserProfile,
  newPassword: string,
  onProgress?: (step: string) => void
): Promise<UserProfile> => {
  if (!checkIsAdmin(auth.currentUser)) {
    throw new Error('Solo el administrador autorizado puede asignar contraseñas a otros usuarios.');
  }

  const trimmedPass = newPassword.trim();
  if (trimmedPass.length < 6) {
    throw new Error('La contraseña debe tener al menos 6 caracteres para poder activarse.');
  }

  if (targetUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Por seguridad, la contraseña del administrador principal no se puede reasignar desde este asistente.');
  }

  if (targetUser.authProvider === 'google') {
    throw new Error('Esta cuenta accede mediante Google («Continuar con Google») y no utiliza contraseña local.');
  }

  onProgress?.('Leyendo historias guardadas del alumno...');
  const existingProjects = await adminListUserProjects(targetUser.id);

  const visibleEmail = stripRecoverySuffix(
    targetUser.email || `${normalizeUsername(targetUser.displayName || 'alumno') || 'alumno'}@clase.local`
  );
  const atIdx = visibleEmail.indexOf('@');
  const localPart = atIdx > 0 ? visibleEmail.slice(0, atIdx) : (normalizeUsername(targetUser.displayName || 'alumno') || 'alumno');
  const domainPart = atIdx > 0 ? visibleEmail.slice(atIdx + 1) : 'clase.local';
  const newAuthEmail = `${localPart}+pw${Date.now()}@${domainPart}`;

  const displayName = targetUser.displayName || localPart;
  const createdAt = targetUser.createdAt || new Date().toISOString();

  const { helperAuth, helperDb } = getAdminHelperFirebase();
  try {
    onProgress?.('Creando nueva credencial con la contraseña fácil...');
    const cred = await createUserWithEmailAndPassword(helperAuth, newAuthEmail, trimmedPass);
    const newUser = cred.user;
    await updateProfile(newUser, { displayName });
    const newUid = newUser.uid;

    const updatedProfile: UserProfile = {
      id: newUid,
      email: visibleEmail,
      authEmail: newAuthEmail,
      displayName,
      role: 'author',
      authProvider: 'password',
      createdAt,
    };

    onProgress?.('Sincronizando perfil del alumno...');
    await setDoc(doc(helperDb, 'users', newUid), updatedProfile);

    for (let i = 0; i < existingProjects.length; i++) {
      const proj = existingProjects[i];
      onProgress?.(`Conservando historia (${i + 1}/${existingProjects.length}): ${proj.name}...`);
      await setDoc(doc(helperDb, 'users', newUid, 'projects', proj.id), {
        ...proj,
        ownerId: newUid,
      });
    }

    onProgress?.('Actualizando acceso por usuario y correo...');
    const mappingKeys = new Set<string>();
    const nameKey = normalizeUsername(displayName);
    if (nameKey && nameKey.length >= 2) mappingKeys.add(nameKey);
    mappingKeys.add(normalizeEmailLookupKey(visibleEmail));

    const prefixKey = normalizeUsername(localPart);
    if (prefixKey && prefixKey.length >= 2 && prefixKey !== nameKey) {
      try {
        const existingPrefix = await getDoc(doc(db, 'usernames', prefixKey));
        if (!existingPrefix.exists() || existingPrefix.data()?.uid === targetUser.id) {
          mappingKeys.add(prefixKey);
        }
      } catch {
        // Ignorar
      }
    }

    // Reapuntar también cualquier mapeo previo que apuntase al UID anterior
    try {
      const oldMappingsSnap = await getDocs(
        query(collection(db, 'usernames'), where('uid', '==', targetUser.id))
      );
      oldMappingsSnap.docs.forEach(d => mappingKeys.add(d.id));
    } catch (lookupErr) {
      console.warn('No se pudieron consultar mapeos previos:', lookupErr);
    }

    for (const key of mappingKeys) {
      await setDoc(doc(db, 'usernames', key), {
        username: displayName,
        email: visibleEmail,
        authEmail: newAuthEmail,
        uid: newUid,
        createdAt,
      }, { merge: true });
    }

    onProgress?.('Limpiando registro anterior...');
    await adminDeleteUserAccount(targetUser.id);

    return updatedProfile;
  } finally {
    await signOut(helperAuth).catch(() => {});
  }
};

// Generador de contraseñas didácticas y fáciles de recordar (Dos palabras en español + número de 2 cifras)
const MEMORABLE_WORDS_PRIMARY = [
  'Dragon', 'Gato', 'Lobo', 'Tigre', 'Leon', 'Oso', 'Zorro', 'Aguila',
  'Halcon', 'Puma', 'Buho', 'Delfin', 'Luna', 'Sol', 'Estrella', 'Nube',
  'Rayo', 'Bosque', 'Rio', 'Monte', 'Castillo', 'Espada', 'Escudo',
  'Brujula', 'Mapa', 'Libro', 'Pluma', 'Magia', 'Fenix', 'Cometa',
  'Robot', 'Cohete', 'Pirata', 'Mago', 'Duende', 'Barco'
];

const MEMORABLE_WORDS_SECONDARY = [
  'Azul', 'Rojo', 'Verde', 'Oro', 'Plata', 'Blanco', 'Claro', 'Fuerte',
  'Veloz', 'Sabio', 'Noble', 'Bravo', 'Feliz', 'Grande', 'Magico', 'Real',
  'Libre', 'Dulce', 'Firme', 'Alto', 'Nuevo', 'Vivo', 'Listo', 'Puro'
];

export const generateMemorablePassword = (): string => {
  const word1 = MEMORABLE_WORDS_PRIMARY[Math.floor(Math.random() * MEMORABLE_WORDS_PRIMARY.length)];
  const word2 = MEMORABLE_WORDS_SECONDARY[Math.floor(Math.random() * MEMORABLE_WORDS_SECONDARY.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${word1}${word2}${num}`;
};

// Alias de compatibilidad hacia atrás
export const generateStrongPassword = (): string => generateMemorablePassword();

export const subscribeToAuth = (callback: (user: User | null) => void) => {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
    }
    callback(user);
  });
};
