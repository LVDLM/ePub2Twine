import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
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
  orderBy
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const ADMIN_EMAIL = 'lavozdelosmuertos@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
  displayName: string;
  role?: string;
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

export const resolveEmailFromIdentifier = async (identifier: string): Promise<string> => {
  const trimmed = identifier.trim();
  if (!trimmed) {
    throw new Error('Introduce un nombre de usuario o correo electrónico.');
  }

  // Si contiene @, es un correo electrónico directamente
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }

  // Atajo para el administrador
  if (trimmed.toLowerCase() === 'lavozdelosmuertos') {
    return ADMIN_EMAIL;
  }

  const usernameKey = normalizeUsername(trimmed);
  if (!usernameKey) {
    throw new Error('El nombre de usuario no es válido.');
  }

  try {
    const userDoc = await getDoc(doc(db, 'usernames', usernameKey));
    if (userDoc.exists() && userDoc.data()?.email) {
      return userDoc.data().email;
    }
  } catch (err) {
    console.warn('Error al consultar nombre de usuario en Firestore:', err);
  }

  throw new Error(`No se encontró ninguna cuenta asociada al usuario "${trimmed}". Comprueba que esté bien escrito o introduce tu correo.`);
};

export const syncUserProfile = async (user: User, customName?: string) => {
  const userDocRef = doc(db, 'users', user.uid);
  const isAdmin = checkIsAdmin(user);
  const displayName = customName || user.displayName || user.email?.split('@')[0] || 'Autor';
  const email = user.email || '';

  await setDoc(userDocRef, {
    id: user.uid,
    email,
    displayName,
    role: isAdmin ? 'admin' : 'author',
    createdAt: new Date().toISOString()
  }, { merge: true });

  // Mapear el nombre de usuario y el prefijo del correo en la colección 'usernames' para login instantáneo por usuario
  if (email) {
    const keys = new Set<string>();
    const keyFromDisplay = normalizeUsername(displayName);
    if (keyFromDisplay && keyFromDisplay.length >= 2) keys.add(keyFromDisplay);

    const emailPrefix = email.split('@')[0];
    const keyFromEmail = normalizeUsername(emailPrefix);
    if (keyFromEmail && keyFromEmail.length >= 2) keys.add(keyFromEmail);

    for (const k of keys) {
      try {
        await setDoc(doc(db, 'usernames', k), {
          username: displayName,
          email,
          uid: user.uid,
          createdAt: new Date().toISOString()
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

  const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, pass);
  const user = cred.user;
  if (trimmedUsername) {
    await updateProfile(user, { displayName: trimmedUsername });
  }
  await syncUserProfile(user, trimmedUsername);
  return user;
};

// Inicio de sesión permitiendo tanto nombre de usuario como correo electrónico
export const loginWithEmailOrUsername = async (identifier: string, pass: string): Promise<User> => {
  const email = await resolveEmailFromIdentifier(identifier);
  const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
  await syncUserProfile(cred.user);
  return cred.user;
};

// Compatibilidad hacia atrás
export const loginWithEmailPassword = loginWithEmailOrUsername;

// Recuperación de contraseña admitiendo nombre de usuario o correo electrónico
export const recoverPassword = async (identifier: string): Promise<string> => {
  const email = await resolveEmailFromIdentifier(identifier);
  await sendPasswordResetEmail(auth, email.trim());
  return email;
};

// Inicio de sesión con Google
export const loginWithGoogle = async (): Promise<User> => {
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    await syncUserProfile(user);
    return user;
  } catch (error) {
    console.error('Google Sign-in failed', error);
    throw error;
  }
};

export const logout = async () => {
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

// Enviar enlace de restablecimiento / nueva contraseña como administrador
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

// Generador de contraseñas seguras y legibles para sugerencias a usuarios durante pruebas
export const generateStrongPassword = (length = 12): string => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const numbers = '23456789';
  const symbols = '!@#$%&*?_-';
  const all = upper + lower + numbers + symbols;
  let pass = '';
  pass += upper[Math.floor(Math.random() * upper.length)];
  pass += lower[Math.floor(Math.random() * lower.length)];
  pass += numbers[Math.floor(Math.random() * numbers.length)];
  pass += symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 4; i < length; i++) {
    pass += all[Math.floor(Math.random() * all.length)];
  }
  return pass.split('').sort(() => Math.random() - 0.5).join('');
};

export const subscribeToAuth = (callback: (user: User | null) => void) => {
  return onAuthStateChanged(auth, callback);
};
