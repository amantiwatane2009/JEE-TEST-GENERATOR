const QUESTION_PAGE_SIZE = 1000;

async function loadQuestionBank() {
  const config = window.SUPABASE_CONFIG;
  if (!config?.url || !config?.publishableKey) {
    throw new Error('Supabase client configuration is missing.');
  }

  const questions = [];
  let offset = 0;
  while (true) {
    const endpoint = new URL('/rest/v1/jee_questions', config.url);
    endpoint.searchParams.set('select', 'source_file,question_id,question');
    endpoint.searchParams.set('order', 'source_file.asc,question_id.asc');
    endpoint.searchParams.set('limit', String(QUESTION_PAGE_SIZE));
    endpoint.searchParams.set('offset', String(offset));

    const response = await fetch(endpoint, {
      headers: { apikey: config.publishableKey, Accept: 'application/json' }
    });
    if (!response.ok) {
      throw new Error('Supabase returned HTTP ' + response.status + '.');
    }

    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Supabase returned an invalid question page.');
    for (const row of rows) {
      let question = row.question;
      if (typeof question === 'string') question = JSON.parse(question);
      if (!question || typeof question !== 'object' || Array.isArray(question)) {
        throw new Error('Invalid question record ' + row.source_file + ':' + row.question_id + '.');
      }
      questions.push(question);
    }

    if (rows.length < QUESTION_PAGE_SIZE) break;
    offset += rows.length;
  }
  return questions;
}

const localQuestions = [
  ...(window.PHYSICS_PDF_QUESTIONS || []),
  ...(window.CHEMICAL_EQUILIBRIUM_QUESTIONS || []),
  ...(window.IONIC_EQUILIBRIUM_QUESTIONS || []),
  ...(window.GOC_QUESTIONS || []),
  ...(window.D_F_BLOCK_QUESTIONS || []),
  ...(window.SOLID_STATE_SOLUTIONS_ELECTROCHEM_QUESTIONS || []),
  ...(window.CHEMICAL_KINETICS_QUESTIONS || []),
  ...(window.PERIODIC_TABLE_QUESTIONS || []),
  ...(window.CHEMICAL_BONDING_QUESTIONS || []),
  ...(window.SALT_ANALYSIS_QUESTIONS || []),
  ...(window.S_BLOCK_QUESTIONS || []),
  ...(window.P_BLOCK_QUESTIONS || []),
  ...(window.COORDINATION_COMPOUNDS_QUESTIONS || []),
  ...(window.SOME_BASIC_CONCEPTS_QUESTIONS || []),
  ...(window.STRUCTURE_OF_ATOM_QUESTIONS || []),
  ...(window.REDOX_REACTIONS_QUESTIONS || []),
  ...(window.CHEMICAL_THERMODYNAMICS_QUESTIONS || []),
  ...(window.MATHS_DIFFERENTIAL_EQUATIONS_QUESTIONS || []),
  ...(window.MATHS_INTEGRATION_AOI_QUESTIONS || []),
  ...(window.MATHS_STRAIGHT_LINES_CONICS_QUESTIONS || []),
  ...(window.VECTOR_ALGEBRA_QUESTIONS || []),
  ...(window.MATHS_SETS_LOG_QUADRATIC_QUESTIONS || []),
  ...(window.MATHS_SEQUENCES_SERIES_BINOMIAL_THEOREM_QUESTIONS || []),
  ...(window.MATHS_COMPLEX_3D_STATISTICS_MATRICES_PNC_PROBABILITY_QUESTIONS || []),
  ...(window.MATHS_FUNCTIONS_LIMITS_DIFF_AOD_QUESTIONS || []),
  ...(window.MATHS_TRIGONOMETRY_QUESTIONS || []),
  ...(window.RESPIRATION_IN_PLANTS_QUESTIONS || []),
  ...(window.BIOLOGY_PDF_QUESTIONS || []),
  ...(window.HYDROCARBONS_QUESTIONS || []),
  ...(window.HALOALKANES_HALOARENES_QUESTIONS || []),
  ...(window.ALCOHOLS_PHENOLS_ETHERS_QUESTIONS || []),
  ...(window.ALDEHYDES_KETONES_CARBOXYLIC_ACIDS_QUESTIONS || []),
  ...(window.BIOMOLECULES_QUESTIONS || []),
  ...(window.COMPOUNDS_CONTAINING_NITROGEN_QUESTIONS || [])
];

const normalizeChapter = chapter => String(chapter ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const replacedPhysicsChapters = new Set([
  ...(window.PHYSICS_PDF_QUESTIONS || []).map(question => question.chapter),
  'Modern Physics',
  'Rotational Motion',
  'Capacitor',
  'Magnetic Effect of Current',
  'Geometrical Optics',
  'COM & Collision',
  'KTG & Thermodynamics',
  'Kinematics',
  'Fluid Mechanics',
  'Semiconductors',
  'Oscillations',
  'Thermal Properties & Heat Transfer',
  'Units Dimensions Errors Vectors',
  'Wave Motion',
  'Work Energy Power'
].map(normalizeChapter));

const isReplacedPhysicsQuestion = question =>
  String(question.subject ?? '').trim().toLowerCase() === 'physics' &&
  replacedPhysicsChapters.has(normalizeChapter(question.chapter));

window.JEE_BANK_READY = loadQuestionBank()
  .then(questions => [...questions.filter(question => !isReplacedPhysicsQuestion(question)), ...localQuestions])
  .catch(error => {
    if (!localQuestions.length) throw error;
    console.warn('Supabase is unavailable; loading the local question banks.');
    return localQuestions;
  });

async function submitQuestionReport(report) {
  const config = window.SUPABASE_CONFIG;
  if (!config?.url || !config?.publishableKey) {
    return { synced: false, error: 'Supabase client configuration is missing.' };
  }
  const endpoint = new URL('/rest/v1/question_reports', config.url);
  const payload = {
    question_key: String(report.questionKey || ''),
    question_id: Number.isFinite(Number(report.id)) ? Number(report.id) : null,
    subject: String(report.subject || ''),
    chapter: String(report.chapter || ''),
    question_no: Number.isFinite(Number(report.questionNo)) ? Number(report.questionNo) : null,
    year: Number.isFinite(Number(report.year)) ? Number(report.year) : null,
    attempt: report.attempt ? String(report.attempt) : null,
    source_section: report.sourceSection ? String(report.sourceSection) : null,
    classes: Array.isArray(report.classes) ? report.classes.map(Number).filter(Number.isFinite) : null,
    image: String(report.image || ''),
    question_type: report.type ? String(report.type) : null,
    bank_answer: report.answer !== undefined && report.answer !== null ? String(report.answer) : null,
    issues: Array.isArray(report.issues) ? report.issues.map(String) : [],
    notes: String(report.notes || ''),
    exam_preset: report.examPreset ? String(report.examPreset) : null,
    selected_class: report.selectedClass ? String(report.selectedClass) : null,
    test_question_number: Number.isFinite(Number(report.testQuestionNumber)) ? Number(report.testQuestionNumber) : null
  };
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: config.publishableKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      throw new Error('Supabase returned HTTP ' + response.status + '.');
    }
    return { synced: true };
  } catch (error) {
    console.warn('Could not sync question report to Supabase:', error);
    return { synced: false, error: error.message };
  }
}

async function fetchQuestionReports(status = 'open') {
  const config = window.SUPABASE_CONFIG;
  if (!config?.url || !config?.publishableKey) {
    throw new Error('Supabase client configuration is missing.');
  }
  const endpoint = new URL('/rest/v1/question_reports', config.url);
  endpoint.searchParams.set(
    'select',
    'id,question_key,question_id,subject,chapter,question_no,year,attempt,source_section,classes,image,question_type,bank_answer,issues,notes,exam_preset,selected_class,test_question_number,status,created_at'
  );
  if (status && status !== 'all') {
    endpoint.searchParams.set('status', 'eq.' + status);
  }
  endpoint.searchParams.set('order', 'created_at.desc');
  endpoint.searchParams.set('limit', '1000');

  const response = await fetch(endpoint, {
    headers: { apikey: config.publishableKey, Accept: 'application/json' }
  });
  if (!response.ok) {
    throw new Error('Supabase returned HTTP ' + response.status + '.');
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Supabase returned an invalid reports response.');
  return rows.map(row => ({
    reportId: row.id,
    questionKey: row.question_key,
    id: row.question_id,
    subject: row.subject,
    chapter: row.chapter || '',
    questionNo: row.question_no,
    year: row.year,
    attempt: row.attempt,
    sourceSection: row.source_section,
    classes: row.classes,
    image: row.image || '',
    type: row.question_type || '',
    answer: row.bank_answer ?? '',
    issues: Array.isArray(row.issues) ? row.issues : [],
    notes: row.notes || '',
    examPreset: row.exam_preset,
    selectedClass: row.selected_class,
    testQuestionNumber: row.test_question_number,
    status: row.status || 'open',
    date: row.created_at,
    synced: true
  }));
}

window.submitQuestionReport = submitQuestionReport;
window.fetchQuestionReports = fetchQuestionReports;
