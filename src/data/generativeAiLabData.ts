/**
 * Authoritative Course Data for Generative AI Lab (CSE407P)
 * Source: CSE407P_Generative AI_Lab_Course_File_CS(DS) A1.pdf
 *
 * Kept strictly separate from CSE407 Theory metadata, CO-PO matrix, and rubrics.
 *
 * PRIVACY GUARANTEE:
 * Contains ZERO student names, roll numbers, attendance/marks sheets,
 * internal staff IDs, or internal approval names.
 */

import type {
  BeyondSyllabusExperiment,
  BloomsLevel,
  CoPoMappingRow,
  CourseMetadata,
  LabEquipmentItem,
  LabRubricComponent,
  LabSession,
  LabSyllabusWeek,
} from '../types/generativeAiCourse.js';
import { BLOOMS_LABELS } from './generativeAiTheoryData.js';

export const LAB_COURSE_METADATA: CourseMetadata = {
  courseCode: 'CSE407P',
  courseTitle: 'Generative AI Lab',
  credits: '0-0-2-1',
  creditBreakdown: {
    lectures: 0,
    tutorials: 0,
    practicals: 2,
    totalCredits: 1,
  },
  courseType: 'Laboratory',
  semester: '6th',
  section: 'A1',
  program: 'B.Tech DS CEC',
  academicYear: '2026–2027',
  batch: '2026-2027',
  facultyName: 'Mr. Hemant Kr. Kushwaha',
  facultyDesignation: 'Assistant Professor',
  department: 'Computer Science and Engineering (APEX)',
  school: 'School of Engineering and Technology',
  institution: 'CGC University, Mohali',
  route: '/academics/courses/generative-ai-lab',
  modeOfEvaluationSummary:
    'Syllabus (p. 9): Laboratory 100% · Rubric (p. 14): Internal 60% / External 40% (Pending faculty alignment on rubric wording)',
};

/**
 * Separate CO-PO / PSO Mapping Matrix from CSE407P Lab Course File (Page 9).
 * Note: The CSE407P PDF provides this distinct mapping table for CO1–CO5
 * without printing separate text definitions for lab CO statements.
 */
export const LAB_CO_PO_MATRIX: CoPoMappingRow[] = [
  { co: 'CO1', PO1: 2, PO2: 2, PO3: null, PO4: null, PO5: 3, PO6: null, PO7: null, PO8: null, PO9: null, PO10: null, PO11: null, PO12: 2, PSO1: 2, PSO2: 2, PSO3: 1 },
  { co: 'CO2', PO1: 3, PO2: 3, PO3: 2, PO4: 2, PO5: 3, PO6: null, PO7: null, PO8: null, PO9: null, PO10: null, PO11: null, PO12: 2, PSO1: 3, PSO2: 2, PSO3: null },
  { co: 'CO3', PO1: 3, PO2: 3, PO3: 3, PO4: 2, PO5: 3, PO6: null, PO7: null, PO8: null, PO9: null, PO10: null, PO11: null, PO12: 2, PSO1: 3, PSO2: 3, PSO3: 2 },
  { co: 'CO4', PO1: 3, PO2: 3, PO3: 3, PO4: 2, PO5: 3, PO6: 1, PO7: null, PO8: null, PO9: null, PO10: 1, PO11: null, PO12: 3, PSO1: 3, PSO2: 3, PSO3: 2 },
  { co: 'CO5', PO1: 2, PO2: 3, PO3: 2, PO4: 2, PO5: 3, PO6: 2, PO7: 2, PO8: 3, PO9: 2, PO10: 2, PO11: 2, PO12: 3, PSO1: 3, PSO2: 3, PSO3: 3 },
];

export const LAB_SYLLABUS_WEEKS: LabSyllabusWeek[] = [
  {
    weekNumber: 1,
    title: 'Introduction to Generative AI',
    topics: [
      'Overview of Generative AI & its applications',
      'Differences between Discriminative and Generative Models',
      'Introduction to Python libraries: TensorFlow, PyTorch, Hugging Face, OpenAI API',
    ],
    labTask: 'Setting up the environment, running a simple AI model',
    relatedLabNumbers: [1],
  },
  {
    weekNumber: 2,
    title: 'Neural Networks & Autoencoders',
    topics: [
      'Basics of Deep Learning (MLPs, CNNs, RNNs)',
      'Autoencoders: Concept and Applications (Denoising, Feature Extraction)',
    ],
    labTask: 'Implementing a basic Autoencoder on MNIST dataset',
    relatedLabNumbers: [2],
  },
  {
    weekNumber: 3,
    title: 'Variational Autoencoders (VAEs)',
    topics: [
      'Introduction to VAEs and Latent Space Representation',
      'Applications of VAEs in image and text generation',
    ],
    labTask: 'Training a VAE for image generation',
    relatedLabNumbers: [3],
  },
  {
    weekNumber: 4,
    title: 'Generative Adversarial Networks (GANs)',
    topics: [
      'Understanding GANs: Generator vs. Discriminator',
      'Applications of GANs in images, text, and video',
    ],
    labTask: 'Implementing a basic GAN for handwritten digit generation',
    relatedLabNumbers: [4],
  },
  {
    weekNumber: 5,
    title: 'Advanced GANs & Conditional GANs',
    topics: [
      'Deep Convolutional GANs (DCGANs)',
      'Conditional GANs (cGANs) for labeled image generation',
    ],
    labTask: 'Training a cGAN on custom datasets',
    relatedLabNumbers: [5],
  },
  {
    weekNumber: 6,
    title: 'Text Generation using RNNs & LSTMs',
    topics: [
      'Introduction to Recurrent Neural Networks (RNNs) & Long Short-Term Memory (LSTMs)',
      'Applications in chatbots, creative writing, and code generation',
    ],
    labTask: 'Implementing a text generator using LSTMs',
    relatedLabNumbers: [6],
  },
  {
    weekNumber: 7,
    title: 'Transformer Models & Large Language Models (LLMs)',
    topics: [
      'Understanding Transformer architecture (Self-attention, Multi-head Attention)',
      'Introduction to GPT, BERT, and T5 models',
    ],
    labTask: "Experimenting with Hugging Face's Transformer models for text generation",
    relatedLabNumbers: [7],
  },
  {
    weekNumber: 8,
    title: 'Diffusion Models for Image Generation',
    topics: [
      'Introduction to Diffusion Models (DALL·E, Stable Diffusion)',
      'Comparison with GANs',
    ],
    labTask: 'Running a pretrained Stable Diffusion model for image synthesis',
    relatedLabNumbers: [8],
  },
  {
    weekNumber: 9,
    title: 'Speech & Music Generation',
    topics: [
      'Overview of AI-generated speech (TTS models like Tacotron)',
      'AI-generated music (Google Magenta, OpenAI Jukebox)',
    ],
    labTask: 'Generating music and speech using AI',
    relatedLabNumbers: [9],
  },
  {
    weekNumber: 10,
    title: 'AI for Code Generation',
    topics: [
      'AI-powered code generation (GitHub Copilot, Code Llama)',
      'Applications in software development and automation',
    ],
    labTask: 'Writing Python scripts with AI assistance',
    relatedLabNumbers: [10],
  },
  {
    weekNumber: 11,
    title: 'Ethics & Challenges in Generative AI',
    topics: [
      'Bias, fairness, and safety in AI-generated content',
      'Deepfakes and misinformation detection',
    ],
    labTask: 'Detecting AI-generated text and images',
    relatedLabNumbers: [11],
  },
  {
    weekNumber: 12,
    title: 'Final Project & Deployment',
    topics: [
      'Students work on a mini-project using Generative AI',
      'Model deployment using Streamlit or Flask',
    ],
    labTask: 'Project presentations and peer review',
    relatedLabNumbers: [12, 13, 14, 15],
  },
];

function makeLabSession(
  labNumber: number,
  plannedDate: string,
  plannedDateISO: string,
  unitLabel: string,
  experimentTitle: string,
  coMapped: string,
  bloomsLevel: BloomsLevel,
  relatedWeek: number,
  toolsSuggested: string[],
  sourceNote?: string
): LabSession {
  return {
    labNumber,
    plannedDate,
    plannedDateISO,
    actualDate: null, // Not yet recorded in official lab course file
    unitLabel,
    experimentTitle,
    coMapped,
    bloomsLevel,
    bloomsLabel: BLOOMS_LABELS[bloomsLevel],
    relatedWeek,
    toolsSuggested,
    sourceNote,
  };
}

export const LAB_SESSIONS: LabSession[] = [
  makeLabSession(1, '13/01/2027', '2027-01-13', 'I',
    'Introduction to Generative AI: Overview, Applications, Discriminative vs. Generative Models, Python Libraries and Environment Setup',
    'CO1', 'II', 1, ['Python 3.10+', 'Jupyter Notebook / Colab', 'TensorFlow / PyTorch', 'Hugging Face']),
  makeLabSession(2, '20/01/2027', '2027-01-20', 'II',
    'Neural Networks and Autoencoders: Understanding MLPs, CNNs, RNNs and Implementing an Autoencoder on MNIST Dataset',
    'CO2', 'III', 2, ['Python', 'TensorFlow 2.x / PyTorch', 'MNIST Dataset']),
  makeLabSession(3, '27/01/2027', '2027-01-27', 'II',
    'Variational Autoencoders (VAEs): Understanding Latent Space Representation and Training a VAE for Image Generation',
    'CO2', 'III', 3, ['Python', 'TensorFlow 2.x / PyTorch', 'Jupyter / Colab']),
  makeLabSession(4, '03/02/2027', '2027-02-03', 'III',
    'Generative Adversarial Networks (GANs): Understanding Generator and Discriminator and Implementing GAN for Handwritten Digit Generation',
    'CO3', 'III', 4, ['Python', 'TensorFlow / PyTorch', 'MNIST']),
  makeLabSession(5, '10/02/2027', '2027-02-10', 'III',
    'Advanced GANs and Conditional GANs: Implementing DCGAN and Training a Conditional GAN on Custom Datasets',
    'CO3', 'III', 5, ['Python', 'PyTorch / TensorFlow', 'Google Colab GPU']),
  makeLabSession(6, '17/02/2027', '2027-02-17', 'IV',
    'Text Generation Using RNNs and LSTMs: Implementing an LSTM-Based Text Generation Model',
    'CO4', 'III', 6, ['Python', 'TensorFlow / PyTorch', 'Jupyter / Colab']),
  makeLabSession(7, '03/03/2027', '2027-03-03', 'IV',
    'Transformer Models and Large Language Models: Exploring GPT, BERT, T5 and Text Generation Using Hugging Face',
    'CO4', 'IV', 7, ['Hugging Face Transformers', 'PyTorch', 'Colab']),
  makeLabSession(8, '10/03/2027', '2027-03-10', 'III, IV',
    'Diffusion Models for Image Generation: Exploring Stable Diffusion and Comparing Diffusion Models with GANs',
    'CO3, CO4', 'IV', 8, ['Hugging Face Diffusers', 'Stable Diffusion', 'Colab GPU']),
  makeLabSession(9, '17/03/2027', '2027-03-17', 'III',
    'Speech and Music Generation: Generating AI-Based Speech and Music Using Available AI Tools and Models',
    'CO4', 'III', 9, ['Tacotron / TTS Tools', 'Google Magenta / Audio Models']),
  makeLabSession(10, '24/03/2027', '2027-03-24', 'IV',
    'AI for Code Generation: Using GitHub Copilot and Code Llama for Python Script Generation and Software Development',
    'CO4', 'III', 10, ['VS Code', 'GitHub Copilot / Code Llama', 'Python']),
  makeLabSession(11, '31/03/2027', '2027-03-31', 'V',
    'Ethics and Challenges in Generative AI: Examining Bias, Fairness, Deepfakes and Detecting AI-Generated Content',
    'CO5', 'IV', 11, ['Python', 'AI Detection & Evaluation Tools']),
  makeLabSession(12, '07/04/2027', '2027-04-07', 'V',
    'Final Project & Deployment: Students work on a mini-project using Generative AI',
    'CO5', 'VI', 12, ['Python', 'TensorFlow / PyTorch / Hugging Face', 'OpenAI API']),
  makeLabSession(13, '21/04/2027', '2027-04-21', 'V',
    'Final Project & Deployment: Model deployment using Streamlit or Flask',
    'CO5', 'VI', 12, ['Streamlit / Flask', 'Python', 'VS Code'],
    'Source Lab PDF cell truncates after "Streamlit or"; completed with "Flask" directly from Week 12 syllabus (p. 8).'),
  makeLabSession(14, '28/04/2027', '2027-04-28', 'V',
    'Final Project & Deployment: Lab — Project presentations and peer review',
    'CO5', 'VI', 12, ['Live Demo', 'Projector / Smart Display']),
  makeLabSession(15, '06/05/2027', '2027-05-06', 'V (Listed as "–" in PDF)',
    'Final Project & Deployment: Lab — Project presentations and peer review (Continuation)',
    'CO5', 'VI', 12, ['Live Demo', 'Projector / Smart Display'],
    'Source Lab PDF lists Unit as "-" and repeats Lab 14 title for the concluding presentation session.'),
];

export const LAB_EQUIPMENT_LIST: LabEquipmentItem[] = [
  { srNo: 1, name: 'Desktop Computer / Laptop', specification: 'Intel Core i5 or above, 8 GB RAM, 256 GB SSD', quantity: '1 per Student / System' },
  { srNo: 2, name: 'Python', specification: 'Version 3.10 or above', quantity: '1 per System' },
  { srNo: 3, name: 'Jupyter Notebook / Google Colab', specification: 'Latest Stable Version', quantity: '1 per Student' },
  { srNo: 4, name: 'TensorFlow', specification: 'Version 2.x or latest stable version', quantity: '1 per System' },
  { srNo: 5, name: 'PyTorch', specification: 'Latest Stable Version', quantity: '1 per System' },
  { srNo: 6, name: 'Hugging Face Transformers', specification: 'Latest Stable Version', quantity: '1 per System' },
  { srNo: 7, name: 'OpenAI API', specification: 'Valid API access and credentials', quantity: '1 per Student / Group' },
  { srNo: 8, name: 'Visual Studio Code', specification: 'Latest Stable Version', quantity: '1 per System' },
  { srNo: 9, name: 'Internet Connection', specification: 'Stable Broadband Connection', quantity: '1 per Lab' },
  { srNo: 10, name: 'Projector / Smart Display', specification: 'HD Display for Practical Demonstrations', quantity: '1 per Lab' },
];

export const LAB_SAFETY_DOS: { title: string; detail: string }[] = [
  { title: 'Shut Down Properly', detail: 'Always shut down the computer correctly after use.' },
  { title: 'Handle Equipment Gently', detail: 'Use the keyboard, mouse, and other devices carefully.' },
  { title: 'Sit Properly', detail: 'Maintain good posture while sitting at your workstation.' },
  { title: 'Follow Instructions', detail: 'Listen carefully to the teacher or lab instructor and follow their instructions.' },
  { title: 'Report Problems', detail: 'Inform the lab in charge immediately if you face any technical issues.' },
  { title: 'Maintain Silence', detail: 'Keep the lab quiet; do not disturb others.' },
  { title: 'Authenticate to Access Internet', detail: 'Always log in and authenticate using your own ID before accessing the internet.' },
  { title: 'Logout Before Leaving', detail: 'Always log out from your internet ID before leaving the system.' },
];

export const LAB_SAFETY_DONTS: { title: string; detail: string }[] = [
  { title: 'No Food or Drinks', detail: 'Eating or drinking inside the lab is strictly prohibited.' },
  { title: 'Do Not Mishandle Equipment', detail: 'Avoid rough handling of computers or accessories.' },
  { title: 'Do Not Download Unapproved Files', detail: 'Do not download anything without permission.' },
  { title: 'Do Not Change Settings', detail: 'Do not alter computer settings without approval.' },
  { title: 'No Personal Use or Games', detail: 'Use computers only for assigned work, not for personal use or gaming.' },
  { title: 'No Loud Talking', detail: 'Avoid shouting or speaking loudly.' },
  { title: "Do Not Use Others' Computers", detail: 'Never touch or use someone else’s computer without permission.' },
  { title: 'No Unauthorized Devices', detail: 'Do not connect your own USB drives or external devices without permission.' },
];

export const LAB_RUBRIC_COMPONENTS: LabRubricComponent[] = [
  {
    component: 'Internal Assessment',
    weightage: '60%',
    description:
      'Continuous evaluation based on laboratory attendance, performance during Tableau practicals, lab record/file submission, practical assignments, dashboard development, and viva-voce conducted throughout the semester.',
    needsFacultyVerification: true,
    verificationNote:
      'Source PDF (Section 12, p. 14) retains legacy wording referencing "Tableau practicals" and "dashboard development". Preserved faithfully here and flagged for faculty update to Generative AI practicals.',
  },
  {
    component: 'External Assessment',
    weightage: '40%',
    description:
      'End Semester Practical Examination including execution of assigned Tableau experiments, visualization/dashboard development, observation/results, record verification, and viva-voce conducted by the University.',
    needsFacultyVerification: true,
    verificationNote:
      'Source PDF (Section 12, p. 14) retains legacy wording referencing "assigned Tableau experiments". Also verify alignment with Syllabus Mode of Evaluation ("Laboratory 100%", p. 9).',
  },
  {
    component: 'Total',
    weightage: '100%',
    description: 'Overall assessment is based on internal laboratory performance and external practical examination.',
  },
];

export const LAB_BEYOND_SYLLABUS: BeyondSyllabusExperiment[] = [
  {
    srNo: 1,
    title: 'Advanced Prompt Engineering using Zero-Shot, Few-Shot and Chain-of-Thought Prompting Techniques',
    coAddressed: 'CO1, CO4',
    skillsAddressed: 'Prompt Engineering, Critical Thinking, LLM Interaction',
    sourceNote: 'Skills column slightly clipped at PDF print margin (p. 17).',
  },
  {
    srNo: 2,
    title: 'Development of an AI-Powered Chatbot using LLM APIs with Context-Aware Responses',
    coAddressed: 'CO4, CO5',
    skillsAddressed: 'Chatbot Development, API Integration, Conversational AI',
    sourceNote: 'Skills column slightly clipped at PDF print margin (p. 17).',
  },
  {
    srNo: 3,
    title: 'Development of an AI-Based Image Captioning and Multimodal Question-Answering System',
    coAddressed: 'CO4, CO5',
    skillsAddressed: 'Computer Vision, Multimodal AI, Image Understanding',
    sourceNote: 'Skills column slightly clipped at PDF print margin (p. 17).',
  },
  {
    srNo: 4,
    title: 'Implementation of Semantic Search using Text Embeddings and Vector Databases',
    coAddressed: 'CO4, CO5',
    skillsAddressed: 'Semantic Search, Embeddings, Vector Database Management',
    sourceNote: 'Skills column slightly clipped at PDF print margin (p. 17).',
  },
  {
    srNo: 5,
    title: 'Development of an AI-Powered Educational Assistant for Automated Question Generation and Answer Evaluation',
    coAddressed: 'CO4, CO5',
    skillsAddressed: 'Educational AI, Automated Assessment, Application Development',
    sourceNote: 'Skills column slightly clipped at PDF print margin (p. 17).',
  },
];
