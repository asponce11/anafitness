'use strict';
/* Datos iniciales de ANAfitness. Aquí no va ningún dato personal: el historial vive solo en el móvil. */

/* Tipos de ejercicio: qué se apunta en cada serie.
   kg = peso total de la barra o el aparato (en mancuernas, la suma de las dos). */
const KINDS = {
  peso:   { name: 'Peso × reps', short: 'kg × reps', fields: ['kg', 'reps'] },
  reps:   { name: 'Solo repeticiones', short: 'reps', fields: ['reps'] },
  dist:   { name: 'Distancia y tiempo', short: 'metros · tiempo', fields: ['m', 'sec'] },
  tiempo: { name: 'Tiempo', short: 'tiempo', fields: ['sec'] },
  cal:    { name: 'Calorías', short: 'cal', fields: ['cal'] },
};

// [id, nombre, tipo]
const SEED_EXERCISES = [
  ['back-squat', 'Sentadilla trasera (back squat)', 'peso'],
  ['front-squat', 'Sentadilla frontal (front squat)', 'peso'],
  ['deadlift', 'Peso muerto', 'peso'],
  ['bench', 'Press banca', 'peso'],
  ['strict-press', 'Press militar (strict press)', 'peso'],
  ['push-press', 'Push press', 'peso'],
  ['clean', 'Cargada (clean)', 'peso'],
  ['power-clean', 'Power clean', 'peso'],
  ['snatch', 'Arrancada (snatch)', 'peso'],
  ['thruster', 'Thruster', 'peso'],
  ['hip-thrust', 'Hip thrust', 'peso'],
  ['kb-swing', 'Kettlebell swing', 'peso'],
  ['wall-ball', 'Wall ball', 'peso'],
  ['lunges', 'Zancadas', 'peso'],
  ['row-barbell', 'Remo con barra', 'peso'],
  ['pullups', 'Dominadas', 'reps'],
  ['pushups', 'Flexiones', 'reps'],
  ['burpees', 'Burpees', 'reps'],
  ['box-jumps', 'Box jumps', 'reps'],
  ['t2b', 'Toes to bar', 'reps'],
  ['situps', 'Abdominales (sit-ups)', 'reps'],
  ['du', 'Dobles de comba (double unders)', 'reps'],
  ['run', 'Carrera', 'dist'],
  ['row-erg', 'Remo ergómetro', 'dist'],
  ['ski-erg', 'SkiErg', 'dist'],
  ['bike-cal', 'Assault bike', 'cal'],
  ['row-cal', 'Remo (calorías)', 'cal'],
  ['plank', 'Plancha', 'tiempo'],
  ['hang', 'Suspensión en barra (entreno)', 'tiempo'],
  ['hollow', 'Hollow hold', 'tiempo'],
];

/* Pruebas físicas de la oposición (Policía Nacional, mujeres).
   Baremo ORIENTATIVO tomado de la última convocatoria publicada (escala básica):
   cada número es la marca necesaria para conseguir 1, 2, … 10 puntos.
   Se puede cambiar en Ajustes cuando salga la convocatoria de la escala ejecutiva. */
const PRUEBAS = {
  agilidad: {
    name: 'Circuito de agilidad', short: 'Agilidad', icon: '🔀', lower: true, unit: 's',
    how: 'Recorrido con vallas, picas y colchón. Se cronometra desde la salida hasta superar la última valla. Tirar o tocar un elemento anula el intento.',
    base: [12.7, 12.5, 12.3, 12.0, 11.6, 11.2, 10.8, 10.3, 9.8, 9.3],
  },
  suspension: {
    name: 'Suspensión en barra', short: 'Suspensión', icon: '🤸‍♀️', lower: false, unit: 's',
    how: 'Agarre supino (palmas hacia ti), brazos flexionados y barbilla por encima de la barra. Se para el tiempo cuando la barbilla baja a la altura de la barra. Sin balanceos.',
    base: [36, 41, 46, 52, 57, 63, 70, 78, 86, 95],
  },
  carrera: {
    name: 'Carrera de 1.000 m', short: '1.000 m', icon: '🏃‍♀️', lower: true, unit: 'min',
    how: 'Carrera de 1.000 m en pista o superficie lisa, en grupo. Sin zapatillas de clavos.',
    base: [285, 276, 267, 258, 249, 240, 231, 222, 213, 204],
  },
};

function buildSeed() {
  const exercises = {};
  for (const [id, name, kind] of SEED_EXERCISES) exercises[id] = { id, name, kind };
  const baremos = {};
  for (const k in PRUEBAS) baremos[k] = [...PRUEBAS[k].base];
  return {
    version: 1,
    exercises,
    sessions: [],
    activities: [],
    body: [],
    tests: [],
    baremos,
    draft: null,
    settings: { lastBackup: null, welcomed: false, hideInstall: false },
  };
}
