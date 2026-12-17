/**
 * Authoritative Course Data for Generative AI — Theory (CSE407)
 * Source: CSE407_Generative AI_(DS-6-A)_Auto_Coursefile.pdf
 *
 * PRIVACY GUARANTEE:
 * Contains ZERO student names, roll numbers, attendance/marks records,
 * internal employee IDs, or internal approval signatures.
 */

import type {
  AssignmentProblem,
  BloomsLevel,
  CaseStudyItem,
  CoPoMappingRow,
  CourseMetadata,
  CourseOutcome,
  InnovativePractice,
  MiniProjectItem,
  ProgramOutcomeDefinition,
  PyqQuestion,
  PyqUnitGroup,
  SyllabusTextbook,
  TheoryAssessmentItem,
  TheoryLecture,
  TheoryQuizItem,
  TheoryUnit,
} from '../types/generativeAiCourse.js';

export const BLOOMS_LABELS: Record<BloomsLevel, string> = {
  I: 'Remember',
  II: 'Understand',
  III: 'Apply',
  IV: 'Analyze',
  V: 'Evaluate',
  VI: 'Create',
};

export const THEORY_COURSE_METADATA: CourseMetadata = {
  courseCode: 'CSE407',
  courseTitle: 'Generative AI',
  credits: '3-0-0-3',
  creditBreakdown: {
    lectures: 3,
    tutorials: 0,
    practicals: 0,
    totalCredits: 3,
  },
  courseType: 'Theory',
  semester: '6',
  section: 'A',
  program: 'B.Tech DS CEC',
  academicYear: '2026–2027',
  batch: '2026-2027',
  facultyName: 'Mr. Hemant Kr. Kushwaha',
  facultyDesignation: 'Assistant Professor',
  department: 'Computer Science and Engineering (APEX)',
  school: 'School of Engineering and Technology',
  institution: 'CGC University, Mohali',
  prerequisite: 'CSE303 — Artificial Intelligence',
  antirequisite: 'None',
  version: '1.0',
  route: '/academics/courses/generative-ai',
  modeOfEvaluationSummary: 'Internal 50% (FAT 15% + SAT 15% + Assignments 10% + Quizzes 10%) · End-Semester Exam 50%',
};

export const THEORY_COURSE_OBJECTIVES: string[] = [
  'To explore the evolution of AI/ML and neural networks.',
  'To explore Generative AI models like GANs, VAEs, and Transformers.',
  'To analyze the several pre-processing techniques of Deep Learning.',
  'To understand GAN architectures, their variants, training challenges, and implementation using TensorFlow or PyTorch.',
  'To discuss current trends and future directions in Generative AI research.',
];

export const THEORY_COURSE_OUTCOMES: CourseOutcome[] = [
  {
    code: 'CO1',
    statement: 'Illustrate evolution of AI and significance of Deep Learning.',
  },
  {
    code: 'CO2',
    statement: 'Apply various Neural Network architectures for tasks like image recognition and sequence modeling.',
  },
  {
    code: 'CO3',
    statement: 'Analyze data pre-processing and training techniques for neural networks.',
  },
  {
    code: 'CO4',
    statement: 'Design practical solutions for Generative Adversarial Networks.',
  },
  {
    code: 'CO5',
    statement: 'Implement Real-World Generative AI Application.',
  },
];

export const PROGRAM_OUTCOMES_AND_PSOS: ProgramOutcomeDefinition[] = [
  { code: 'PO1', kind: 'PO', title: 'Engineering Knowledge', description: 'Apply knowledge of mathematics, science, engineering fundamentals, and computing specialization to solve complex engineering problems.' },
  { code: 'PO2', kind: 'PO', title: 'Problem Analysis', description: 'Identify, formulate, review research literature, and analyze complex engineering problems reaching substantiated conclusions.' },
  { code: 'PO3', kind: 'PO', title: 'Design & Development of Solutions', description: 'Design solutions for complex engineering problems and system components with appropriate consideration for societal and operational needs.' },
  { code: 'PO4', kind: 'PO', title: 'Conduct Investigations of Complex Problems', description: 'Use research-based knowledge and research methods including design of experiments, analysis, and interpretation of data.' },
  { code: 'PO5', kind: 'PO', title: 'Modern Tool Usage', description: 'Create, select, and apply appropriate techniques, resources, and modern engineering and AI/ML tools such as TensorFlow, PyTorch, and Hugging Face.' },
  { code: 'PO6', kind: 'PO', title: 'The Engineer and Society', description: 'Apply reasoning informed by contextual knowledge to assess societal, health, safety, legal, and cultural responsibilities.' },
  { code: 'PO7', kind: 'PO', title: 'Environment and Sustainability', description: 'Understand the impact of professional engineering solutions in societal and environmental contexts and demonstrate knowledge of sustainable development.' },
  { code: 'PO8', kind: 'PO', title: 'Ethics', description: 'Apply ethical principles and commit to professional ethics, responsible AI practices, and engineering norms.' },
  { code: 'PO9', kind: 'PO', title: 'Individual and Team Work', description: 'Function effectively as an individual, and as a member or leader in diverse teams and multidisciplinary settings.' },
  { code: 'PO10', kind: 'PO', title: 'Communication', description: 'Communicate effectively on complex engineering activities through clear documentation, presentations, and technical discourse.' },
  { code: 'PO11', kind: 'PO', title: 'Project Management and Finance', description: 'Demonstrate knowledge and understanding of engineering and management principles and apply them to manage projects.' },
  { code: 'PO12', kind: 'PO', title: 'Life-Long Learning', description: 'Recognize the need for and engage in independent and life-long learning in the context of rapidly evolving AI technologies.' },
  { code: 'PSO1', kind: 'PSO', title: 'Data Science & AI Foundations', description: 'Apply mathematical, statistical, and algorithmic foundations to analyze data and build intelligent systems.' },
  { code: 'PSO2', kind: 'PSO', title: 'Modern AI Engineering & Systems', description: 'Design, train, evaluate, and deploy deep learning and generative AI workflows using contemporary frameworks.' },
  { code: 'PSO3', kind: 'PSO', title: 'Responsible Real-World Innovation', description: 'Develop ethical, scalable, and domain-aligned AI applications addressing healthcare, finance, media, and enterprise needs.' },
];

export const THEORY_CO_PO_MATRIX: CoPoMappingRow[] = [
  { co: 'CO1', PO1: 3, PO2: 2, PO3: null, PO4: null, PO5: 1, PO6: null, PO7: null, PO8: null, PO9: null, PO10: 1, PO11: null, PO12: 2, PSO1: 2, PSO2: 2, PSO3: 1 },
  { co: 'CO2', PO1: 3, PO2: 3, PO3: 2, PO4: null, PO5: 2, PO6: null, PO7: null, PO8: 3, PO9: null, PO10: 1, PO11: null, PO12: 2, PSO1: 3, PSO2: 2, PSO3: null },
  { co: 'CO3', PO1: 3, PO2: 3, PO3: 2, PO4: 2, PO5: 3, PO6: null, PO7: null, PO8: null, PO9: 1, PO10: 1, PO11: null, PO12: 2, PSO1: 3, PSO2: 3, PSO3: null },
  { co: 'CO4', PO1: 3, PO2: 3, PO3: 3, PO4: 2, PO5: 3, PO6: null, PO7: null, PO8: 1, PO9: 1, PO10: 1, PO11: null, PO12: 2, PSO1: 3, PSO2: 3, PSO3: 2 },
  { co: 'CO5', PO1: 2, PO2: 3, PO3: 3, PO4: 2, PO5: 3, PO6: 2, PO7: 2, PO8: 3, PO9: 2, PO10: 2, PO11: 2, PO12: 3, PSO1: 3, PSO2: 3, PSO3: 3 },
];

export const THEORY_UNITS: TheoryUnit[] = [
  {
    unitNumber: 1,
    roman: 'I',
    slug: 'unit-1',
    title: 'Foundations of AI and Neural Networks',
    hours: 10,
    officialSyllabusText:
      'History and evolution of AI/ML, Deep learning revolution, Transfer learning, History of Neural Natural Language Processing, Structure of Artificial Neural Networks, Steps in Training an Artificial Neural Network, Parameters and Hyper parameters, Back propagation.',
    keyTopics: [
      'History & Evolution of AI/ML',
      'Deep Learning Revolution',
      'Transfer Learning & Fine-Tuning',
      'History of Neural NLP',
      'Artificial Neural Network Structure',
      'Training Steps, Parameters & Hyperparameters',
      'Forward & Backpropagation',
    ],
    primaryCOs: ['CO1', 'CO2'],
    lectureRange: [1, 10],
  },
  {
    unitNumber: 2,
    roman: 'II',
    slug: 'unit-2',
    title: 'Advanced Neural Network Architectures',
    hours: 10,
    officialSyllabusText:
      'Introduction to advanced architectures, Introduction to Generative AI Models: Generative Adversarial Networks (GANs), Variational Auto encoders (VAEs), Transformers, Attention Mechanism in detail, Long Short-Term Memory Networks (LSTMs).',
    keyTopics: [
      'Generative vs. Discriminative Paradigms',
      'GANs & Variational Autoencoders (VAEs)',
      'Transformer Encoder–Decoder Architecture',
      'Self-Attention, Scaled Dot-Product & Multi-Head Attention',
      'Long Short-Term Memory Networks (LSTMs)',
      'Comparative Architecture Analysis',
    ],
    primaryCOs: ['CO2'],
    lectureRange: [11, 20],
  },
  {
    unitNumber: 3,
    roman: 'III',
    slug: 'unit-3',
    title: 'Data Preprocessing',
    hours: 8,
    officialSyllabusText:
      'Probability and Statistics, Data Preprocessing Techniques, Model Training Techniques, probability distributions, statistical inference, feature selection, normalization, model evaluation, and training methods, and their application in building and illustrating intelligent systems.',
    keyTopics: [
      'Probability, Statistics & Distributions',
      'Statistical Inference & Hypothesis Testing',
      'Data Cleaning & Missing Value Handling',
      'Feature Selection & Normalization',
      'Model Evaluation & Validation Methods',
      'Model Training Techniques',
    ],
    primaryCOs: ['CO3'],
    lectureRange: [21, 28],
  },
  {
    unitNumber: 4,
    roman: 'IV',
    slug: 'unit-4',
    title: 'Generative Adversarial Networks (GANs)',
    hours: 9,
    officialSyllabusText:
      'Introduction to GANs: Architecture & Working (Generator vs Discriminator), Types of GANs: DCGAN, WGAN, StyleGAN, CycleGAN, Training Challenges: Mode Collapse, Vanishing Gradient, Stability Issues, Implementing GANs with TensorFlow/PyTorch.',
    keyTopics: [
      'Adversarial Minimax Game (Generator vs. Discriminator)',
      'DCGAN & Wasserstein GAN (WGAN)',
      'StyleGAN & CycleGAN',
      'Mode Collapse & Vanishing Gradients',
      'Training Stability Techniques',
      'TensorFlow / PyTorch GAN Implementation',
    ],
    primaryCOs: ['CO4'],
    lectureRange: [29, 37],
  },
  {
    unitNumber: 5,
    roman: 'V',
    slug: 'unit-5',
    title: 'Generative AI Applications',
    hours: 8,
    officialSyllabusText:
      'Content Generation & Enhancement, Applications in Various Fields: Art and Creativity, Image and Video Generation, Text Generation, Music Composition, Healthcare Finance. Real-world use cases and challenges in deploying generative AI models.',
    keyTopics: [
      'Content Generation & Enhancement',
      'Art, Creativity, Image & Video Generation',
      'Text Generation & Music Composition',
      'Generative AI in Healthcare & Finance',
      'Real-World Deployment, Privacy & Responsible AI',
    ],
    primaryCOs: ['CO5'],
    lectureRange: [38, 45],
  },
];

function makeLecture(
  lectureNumber: number,
  plannedDate: string,
  plannedDateISO: string,
  unitNumber: 1 | 2 | 3 | 4 | 5,
  unitRoman: 'I' | 'II' | 'III' | 'IV' | 'V',
  topic: string,
  coMapped: string,
  bloomsLevel: BloomsLevel,
  teachingMethod: string,
  keyConcepts: string[],
  studyFocus: string,
  isExtraLecture = false
): TheoryLecture {
  return {
    lectureNumber,
    plannedDate,
    plannedDateISO,
    isExtraLecture,
    actualDate: null, // Not yet recorded in official course file
    unitNumber,
    unitRoman,
    topic,
    coMapped,
    bloomsLevel,
    bloomsLabel: BLOOMS_LABELS[bloomsLevel],
    teachingMethod,
    keyConcepts,
    studyFocus,
  };
}

export const THEORY_LECTURES: TheoryLecture[] = [
  // UNIT I (Lectures 1–10)
  makeLecture(1, '13/01/2027', '2027-01-13', 1, 'I', 'Introduction and History of Artificial Intelligence', 'CO1', 'I', 'Lecture',
    ['Turing Test & Dartmouth Workshop', 'Symbolic AI vs. Connectionism', 'AI Winters & Milestones', 'Relationship between AI, ML & DL'],
    'Trace major AI milestones and distinguish rule-based intelligence from learning-based systems.'),
  makeLecture(2, '14/01/2027', '2027-01-14', 1, 'I', 'Evolution of Machine Learning and Deep Learning Revolution', 'CO1', 'II', 'Lecture',
    ['Statistical Machine Learning', 'Representation Learning', 'GPU Compute & Large Datasets', 'Deep Learning Breakthroughs'],
    'Understand why feature engineering gave way to multi-layer representation learning.'),
  makeLecture(3, '20/01/2027', '2027-01-20', 1, 'I', 'Transfer Learning: Concepts and Applications', 'CO1', 'II', 'Lecture and Discussion',
    ['Pre-trained Representations', 'Feature Extraction vs. Fine-Tuning', 'Domain Adaptation', 'Data Efficiency'],
    'Compare training from scratch against adapting pre-trained backbone models.'),
  makeLecture(4, '21/01/2027', '2027-01-21', 1, 'I', 'History of Neural Natural Language Processing', 'CO1', 'II', 'Lecture',
    ['Bag-of-Words to Word Embeddings', 'Word2Vec & GloVe', 'Sequence Models in NLP', 'Rise of Contextual Language Models'],
    'Follow the shift from sparse n-grams to dense neural word and contextual representations.'),
  makeLecture(5, '22/01/2027', '2027-01-22', 1, 'I', 'Structure of Artificial Neural Networks', 'CO1', 'II', 'Lecture with Diagram',
    ['Biological vs. Artificial Neuron', 'Input, Hidden & Output Layers', 'Feedforward Topology', 'Universal Approximation Intuition'],
    'Map how layered weighted connections transform raw inputs into predictions.'),
  makeLecture(6, '27/01/2027', '2027-01-27', 1, 'I', 'Components of Artificial Neural Networks', 'CO1', 'II', 'Lecture and Discussion',
    ['Weights & Biases', 'Activation Functions (Sigmoid, Tanh, ReLU)', 'Loss Functions', 'Output Layer Formulations'],
    'Examine how non-linear activation functions enable networks to learn complex decision boundaries.'),
  makeLecture(7, '28/01/2027', '2027-01-28', 1, 'I', 'Steps in Training an Artificial Neural Network', 'CO2', 'III', 'Demonstration',
    ['Weight Initialization', 'Forward Propagation', 'Loss Computation', 'Gradient Descent & Weight Updates'],
    'Walk step-by-step through one full epoch of neural network training.'),
  makeLecture(8, '29/01/2027', '2027-01-29', 1, 'I', 'Parameters and Hyperparameters', 'CO2', 'II', 'Lecture',
    ['Learnable Weights & Biases', 'Learning Rate & Batch Size', 'Epochs, Depth & Width', 'Regularization Hyperparameters'],
    'Differentiate parameters learned by optimization from hyperparameters chosen prior to training.'),
  makeLecture(9, '03/02/2027', '2027-02-03', 1, 'I', 'Backpropagation: Concepts and Working', 'CO2', 'III', 'Numerical Examples',
    ['Chain Rule of Calculus', 'Local Gradients & Error Signals', 'Weight Update Equations', 'Vanishing Gradient Intuition'],
    'Compute gradient updates by hand on a small multi-layer network using the chain rule.'),
  makeLecture(10, '04/02/2027', '2027-02-04', 1, 'I', 'Backpropagation and Neural Network Training: Consolidation', 'CO2', 'III', 'Problem-Based Learning',
    ['End-to-End Forward & Backward Pass', 'Diagnosing Convergence Issues', 'Unit I Concept Synthesis', 'FAT Readiness'],
    'Consolidate Unit I theory through numerical training exercises and troubleshooting scenarios.'),

  // UNIT II (Lectures 11–20)
  makeLecture(11, '05/02/2027', '2027-02-05', 2, 'II', 'Introduction to Advanced Neural Network Architectures', 'CO2', 'II', 'Lecture',
    ['Limits of Vanilla MLPs', 'Inductive Biases (Spatial, Sequential)', 'CNNs, RNNs & Autoencoders', 'Modern Deep Architectures'],
    'Identify why specialized neural architectures outperform dense networks on images and sequences.'),
  makeLecture(12, '10/02/2027', '2027-02-10', 2, 'II', 'Introduction to Generative AI Models', 'CO2', 'II', 'Lecture and Discussion',
    ['Generative vs. Discriminative Modeling', 'Learning Data Distributions P(X)', 'Latent Variables & Sampling', 'Overview of GANs, VAEs & Transformers'],
    'Contrast predicting labels P(Y|X) with synthesizing novel samples from P(X).'),
  makeLecture(13, '11/02/2027', '2027-02-11', 2, 'II', 'Generative Adversarial Networks (GANs): Overview', 'CO2', 'II', 'Lecture with Diagram',
    ['Generator Network', 'Discriminator Network', 'Adversarial Feedback Loop', 'Synthetic Sample Generation'],
    'Grasp the high-level two-player intuition behind adversarial generation before Unit IV deep dive.'),
  makeLecture(14, '12/02/2027', '2027-02-12', 2, 'II', 'Variational Autoencoders (VAEs): Concepts and Working', 'CO2', 'II', 'Lecture',
    ['Probabilistic Encoder & Decoder', 'Continuous Latent Space', 'Reconstruction Loss + KL Divergence', 'Reparameterization Trick'],
    'Understand how VAEs regularize the latent space to enable smooth sampling and interpolation.'),
  makeLecture(15, '17/02/2027', '2027-02-17', 2, 'II', 'Transformers: Architecture and Working', 'CO2', 'II', 'Lecture with Diagram',
    ['Encoder–Decoder Stack', 'Positional Encoding', 'Residual Connections & LayerNorm', 'Parallel Sequence Processing'],
    'Trace how Transformers replace recurrence with attention to model long-range dependencies.'),
  makeLecture(16, '18/02/2027', '2027-02-18', 2, 'II', 'Attention Mechanism: Fundamentals', 'CO2', 'II', 'Lecture',
    ['Bottleneck in Seq2Seq Models', 'Context Vectors & Alignment Scores', 'Soft Attention Intuition', 'Self-Attention Concept'],
    'See how attention lets a model dynamically weight relevant parts of an input sequence.'),
  makeLecture(17, '19/02/2027', '2027-02-19', 2, 'II', 'Attention Mechanism: Detailed Working', 'CO2', 'III', 'Worked Examples',
    ['Query, Key & Value Projections', 'Scaled Dot-Product Attention', 'Softmax Weighting', 'Multi-Head Attention'],
    'Work through Q, K, V matrix shapes, scaling by √d_k, and multi-head concatenation.'),
  makeLecture(18, '24/02/2027', '2027-02-24', 2, 'II', 'Long Short-Term Memory Networks (LSTMs)', 'CO2', 'II', 'Lecture with Diagram',
    ['Vanishing Gradients in Vanilla RNNs', 'Cell State Highway', 'Forget, Input & Output Gates', 'Sequence Modeling Applications'],
    'Analyze how gated memory cells preserve information across long temporal horizons.'),
  makeLecture(19, '25/02/2027', '2027-02-25', 2, 'II', 'Applications of Advanced Neural Network Architectures', 'CO2', 'III', 'Case-Based Discussion',
    ['Image Synthesis & Translation', 'Recommendation & Description Generation', 'Time-Series & Text Modeling', 'Architecture Selection'],
    'Match real-world engineering scenarios to appropriate neural and generative architectures.'),
  makeLecture(20, '26/02/2027', '2027-02-26', 2, 'II', 'Comparative Study of GANs, VAEs, Transformers and LSTMs', 'CO2', 'IV', 'Comparative Analysis',
    ['Training Objectives Comparison', 'Sample Quality vs. Stability', 'Parallelism & Context Length', 'Trade-Off Matrix'],
    'Critically evaluate strengths, failure modes, and compute profiles across all four architectures.'),

  // UNIT III (Lectures 21–28)
  makeLecture(21, '27/02/2027', '2027-02-27', 3, 'III', 'Probability and Statistics: Fundamentals', 'CO3', 'II', 'Lecture and Numerical Examples',
    ['Random Variables & Conditional Probability', 'Bayes Theorem', 'Mean, Variance & Covariance', 'Descriptive Statistics for ML'],
    'Refresh core probability rules and summary statistics required for generative modeling.', true),
  makeLecture(22, '10/03/2027', '2027-03-10', 3, 'III', 'Probability Distributions', 'CO3', 'II', 'Lecture and Numerical Examples',
    ['Bernoulli, Binomial & Categorical', 'Gaussian / Normal Distribution', 'Multivariate Distributions', 'Latent Prior Distributions'],
    'Connect discrete and continuous probability distributions to neural loss functions and priors.'),
  makeLecture(23, '11/03/2027', '2027-03-11', 3, 'III', 'Statistical Inference', 'CO3', 'III', 'Problem-Based Learning',
    ['Sampling & Point Estimation', 'Maximum Likelihood Estimation (MLE)', 'Hypothesis Testing & Confidence Intervals', 'Bias–Variance Intuition'],
    'Apply statistical inference and MLE reasoning to parameter estimation problems.'),
  makeLecture(24, '12/03/2027', '2027-03-12', 3, 'III', 'Introduction to Data Preprocessing Techniques', 'CO3', 'II', 'Lecture and Demonstration',
    ['Data Cleaning & Deduplication', 'Missing Value Imputation', 'Outlier Detection', 'Categorical Encoding Pipelines'],
    'Design reproducible preprocessing workflows before feeding raw data to deep networks.'),
  makeLecture(25, '17/03/2027', '2027-03-17', 3, 'III', 'Data Preprocessing: Feature Selection', 'CO3', 'III', 'Practical Demonstration',
    ['Filter, Wrapper & Embedded Methods', 'Correlation & Mutual Information', 'Curse of Dimensionality', 'Reducing Redundant Features'],
    'Select informative attributes to improve convergence speed and model generalization.'),
  makeLecture(26, '18/03/2027', '2027-03-18', 3, 'III', 'Data Normalization and Feature Scaling', 'CO3', 'III', 'Practical Demonstration',
    ['Min-Max Normalization', 'Z-Score Standardization', 'Impact on Gradient Descent', 'Avoiding Data Leakage across Splits'],
    'Scale numerical features properly and explain why fit/transform must respect train–test boundaries.'),
  makeLecture(27, '19/03/2027', '2027-03-19', 3, 'III', 'Model Evaluation Techniques', 'CO3', 'IV', 'Case-Based Discussion',
    ['Train / Validation / Test Splits', 'Cross-Validation', 'Precision, Recall, F1 & ROC-AUC', 'Overfitting vs. Underfitting Diagnosis'],
    'Interpret validation metrics and select appropriate evaluation criteria for imbalanced or noisy data.'),
  makeLecture(28, '24/03/2027', '2027-03-24', 3, 'III', 'Model Training Techniques and Their Applications', 'CO3', 'III', 'Demonstration',
    ['SGD, Momentum & Adam Optimizers', 'Dropout & Weight Decay', 'Batch Normalization & Early Stopping', 'Learning Rate Scheduling'],
    'Combine optimization and regularization strategies to train stable deep models.'),

  // UNIT IV (Lectures 29–37)
  makeLecture(29, '25/03/2027', '2027-03-25', 4, 'IV', 'Introduction to Generative Adversarial Networks', 'CO4', 'II', 'Lecture',
    ['Adversarial Learning Paradigm', 'Explicit vs. Implicit Density Models', 'Noise Vector z Sampling', 'Foundational GAN Paper'],
    'Understand how adversarial feedback replaces hand-crafted pixel-wise reconstruction losses.'),
  makeLecture(30, '31/03/2027', '2027-03-31', 4, 'IV', 'GAN Architecture and Working', 'CO4', 'II', 'Lecture with Diagram',
    ['Minimax Value Function V(D, G)', 'Alternating Training Loop', 'Nash Equilibrium Concept', 'Real vs. Fake Probability Flow'],
    'Trace forward passes, loss terms, and alternating gradient updates in a standard GAN.'),
  makeLecture(31, '01/04/2027', '2027-04-01', 4, 'IV', 'Generator and Discriminator: Roles and Functions', 'CO4', 'III', 'Diagram-Based Explanation',
    ['Upsampling & Transposed Convolutions', 'Binary Classification Discriminator', 'Non-Saturating Generator Loss', 'Balancing Capacity'],
    'Design compatible Generator and Discriminator architectures so neither overpowers the other.'),
  makeLecture(32, '02/04/2027', '2027-04-02', 4, 'IV', 'Deep Convolutional GANs (DCGAN)', 'CO4', 'II', 'Lecture',
    ['Strided Convolutions Replacing Pooling', 'BatchNorm in G and D', 'ReLU / Tanh & LeakyReLU Guidelines', 'Latent Space Arithmetic'],
    'Review the architectural rules that made convolutional GAN training reliable on images.'),
  makeLecture(33, '03/04/2027', '2027-04-03', 4, 'IV', 'Wasserstein GANs (WGAN)', 'CO4', 'II', 'Lecture and Discussion',
    ['Earth-Mover (Wasserstein-1) Distance', 'Critic vs. Discriminator', 'Lipschitz Constraint & Weight Clipping', 'Meaningful Loss Curves'],
    'Understand how Wasserstein distance mitigates vanishing gradients and correlates with sample quality.', true),
  makeLecture(34, '07/04/2027', '2027-04-07', 4, 'IV', 'StyleGAN and CycleGAN', 'CO4', 'II', 'Comparative Discussion',
    ['Mapping Network & AdaIN Style Control', 'Disentangled Latent Space (W)', 'Unpaired Image-to-Image Translation', 'Cycle-Consistency Loss'],
    'Compare high-resolution style-controlled synthesis (StyleGAN) with unpaired domain translation (CycleGAN).'),
  makeLecture(35, '08/04/2027', '2027-04-08', 4, 'IV', 'GAN Training Challenges: Mode Collapse and Vanishing Gradients', 'CO4', 'IV', 'Problem-Based Discussion',
    ['Partial & Complete Mode Collapse', 'Overconfident Discriminator Gradients', 'Oscillating Non-Convergence', 'Diagnostic Signals'],
    'Diagnose why GANs collapse onto limited modes or stall during adversarial optimization.'),
  makeLecture(36, '09/04/2027', '2027-04-09', 4, 'IV', 'GAN Stability Issues and Training Techniques', 'CO4', 'IV', 'Case-Based Discussion',
    ['Label Smoothing & Feature Matching', 'Gradient Penalty (WGAN-GP)', 'Spectral Normalization', 'Evaluation with FID & Inception Score'],
    'Apply stabilization heuristics and quantitative metrics when debugging unstable GAN training.'),
  makeLecture(37, '21/04/2027', '2027-04-21', 4, 'IV', 'Implementing GANs Using TensorFlow/PyTorch', 'CO4', 'III', 'Practical Demonstration',
    ['Dataset Pipeline & Normalization', 'Defining G & D Modules', 'Custom Adversarial Training Step', 'Checkpointing & Sample Visualization'],
    'Translate GAN architecture equations into a working TensorFlow or PyTorch training script.'),

  // UNIT V (Lectures 38–45)
  makeLecture(38, '22/04/2027', '2027-04-22', 5, 'V', 'Introduction to Generative AI Applications', 'CO5', 'II', 'Lecture and Discussion',
    ['Multimodal Application Landscape', 'Foundation Models & APIs', 'Prompting & Grounding Workflows', 'Value Creation Across Industries'],
    'Survey how generative models move from research benchmarks into real user-facing systems.'),
  makeLecture(39, '23/04/2027', '2027-04-23', 5, 'V', 'Content Generation and Enhancement', 'CO5', 'III', 'Demonstration',
    ['Super-Resolution & Denoising', 'Inpainting & Outpainting', 'Automated Drafting & Summarization', 'Human-in-the-Loop Review'],
    'Explore generative workflows for both net-new content synthesis and quality enhancement.'),
  makeLecture(40, '28/04/2027', '2027-04-28', 5, 'V', 'Applications in Art and Creativity', 'CO5', 'III', 'Case-Based Discussion',
    ['Co-Creative Design Workflows', 'Style Transfer & Concept Art', 'Authorship & Copyright Questions', 'Creative Tooling'],
    'Examine how artists and designers integrate generative models alongside originality considerations.'),
  makeLecture(41, '29/04/2027', '2027-04-29', 5, 'V', 'Image and Video Generation', 'CO5', 'III', 'Demonstration',
    ['Text-to-Image Conditioning', 'Temporal Consistency in Video', 'Controllable Generation', 'Compute & Latency Constraints'],
    'Understand the pipeline behind high-fidelity image synthesis and temporally coherent video generation.'),
  makeLecture(42, '30/04/2027', '2027-04-30', 5, 'V', 'Text Generation and Music Composition', 'CO5', 'III', 'Demonstration',
    ['Autoregressive Decoding (Temperature, Top-k, Top-p)', 'Instruction-Tuned LLMs', 'Symbolic & Audio Music Synthesis', 'Hallucination Limitations'],
    'Analyze decoding strategies for text generation and approaches for AI-assisted music and audio composition.'),
  makeLecture(43, '05/05/2027', '2027-05-05', 5, 'V', 'Applications of Generative AI in Healthcare', 'CO5', 'III', 'Case Study',
    ['Clinical Documentation & Patient Summaries', 'Synthetic Medical Imaging', 'Drug Discovery Support', 'Safety, HIPAA & Clinical Validation'],
    'Evaluate high-stakes healthcare use cases requiring strict factual accuracy and patient privacy.'),
  makeLecture(44, '06/05/2027', '2027-05-06', 5, 'V', 'Applications of Generative AI in Finance', 'CO5', 'III', 'Case Study',
    ['Synthetic Fraud Scenario Generation', 'Financial Report Summarization', 'Risk Modeling & Compliance Copilots', 'Auditability & Explainability'],
    'Examine generative AI workflows in banking and finance under regulatory and audit constraints.'),
  makeLecture(45, '07/05/2027', '2027-05-07', 5, 'V', 'Real-World Use Cases and Challenges in Deploying Generative AI Models', 'CO5', 'IV', 'Case-Based Discussion',
    ['Hallucination, Bias & Fairness', 'Privacy, Security & Deepfake Risks', 'Inference Cost, Latency & Monitoring', 'Responsible AI Governance'],
    'Synthesize engineering, ethical, and operational safeguards needed to deploy generative AI responsibly.'),
];

export const THEORY_ASSESSMENT_PLAN: TheoryAssessmentItem[] = [
  { id: 'assess-fat', name: 'First Assessment Test (FAT)', coMapped: 'CO1, CO2, CO3', weightagePercent: 15, scheduledDate: '28/02/2027 – 05/03/2027' },
  { id: 'assess-sat', name: 'Second Assessment Test (SAT)', coMapped: 'CO3, CO4, CO5', weightagePercent: 15, scheduledDate: '12/04/2027 – 20/04/2027' },
  { id: 'assess-a1', name: 'Assignment 1', coMapped: 'CO1, CO2, CO3', weightagePercent: 5, scheduledDate: '25/02/2027' },
  { id: 'assess-a2', name: 'Assignment 2', coMapped: 'CO3, CO4, CO5', weightagePercent: 5, scheduledDate: '08/04/2027' },
  { id: 'assess-q1', name: 'Quiz 1', coMapped: 'CO1, CO2, CO3', weightagePercent: 5, scheduledDate: '26/02/2027' },
  { id: 'assess-q2', name: 'Quiz 2', coMapped: 'CO3, CO4, CO5', weightagePercent: 5, scheduledDate: '10/04/2027' },
  {
    id: 'assess-ese',
    name: 'End-Semester Examination (ESE)',
    coMapped: 'CO1, CO2, CO3, CO4',
    weightagePercent: 50,
    scheduledDate: '10/05/2027',
    sourceNote: 'Source course file table (p. 16) lists CO1–CO4 (CO5 omitted) — flagged for faculty confirmation.',
  },
];

export const THEORY_ASSIGNMENTS: AssignmentProblem[] = [
  {
    id: 'assign-1-u1',
    assignmentNumber: 1,
    unitRoman: 'I',
    unitNumber: 1,
    problemStatement:
      'A healthcare organization wants to develop an AI-based system for understanding and processing medical data. Explain how the evolution from traditional Artificial Intelligence and Machine Learning to Deep Learning has improved intelligent systems. Describe the structure of an Artificial Neural Network, its major components and the steps involved in training the network. Explain the roles of parameters, hyperparameters and backpropagation in improving model performance.',
    coMapped: 'CO1',
    bloomsLevel: 'IV',
    submissionDate: '25/02/2027',
  },
  {
    id: 'assign-1-u2',
    assignmentNumber: 1,
    unitRoman: 'II',
    unitNumber: 2,
    problemStatement:
      'An online shopping platform wants to develop an intelligent product recommendation and description-generation system. Propose a suitable neural network architecture using Transformers and the Attention Mechanism. Explain the roles of Query, Key, Value and Multi-Head Attention in processing product descriptions and user queries.',
    coMapped: 'CO2',
    bloomsLevel: 'III',
    submissionDate: '25/02/2027',
  },
  {
    id: 'assign-1-u3',
    assignmentNumber: 1,
    unitRoman: 'III',
    unitNumber: 3,
    problemStatement:
      'A financial institution has collected customer transaction data containing missing values, inconsistent numerical scales and irrelevant attributes. Develop a preprocessing strategy using suitable data-cleaning, normalization and feature-selection techniques. Justify the selected techniques and explain how they improve model training.',
    coMapped: 'CO3',
    bloomsLevel: 'III',
    submissionDate: '25/02/2027',
  },
  {
    id: 'assign-2-u4',
    assignmentNumber: 2,
    unitRoman: 'IV',
    unitNumber: 4,
    problemStatement:
      'A digital media company wants to generate realistic human-face images using Generative Adversarial Networks. Design a GAN architecture and explain the interaction between the Generator and Discriminator during training. Analyze how mode collapse, vanishing gradients and training instability can affect the generated images.',
    coMapped: 'CO4',
    bloomsLevel: 'IV',
    submissionDate: '08/04/2027',
  },
  {
    id: 'assign-2-u5a',
    assignmentNumber: 2,
    unitRoman: 'V',
    unitNumber: 5,
    problemStatement:
      'A university wants to introduce a Generative AI-powered virtual assistant to handle student queries related to admissions, examinations, fee payments and academic activities. Propose a chatbot-based solution and explain its functionalities, expected benefits, content-generation capabilities and possible limitations.',
    coMapped: 'CO5',
    bloomsLevel: 'III',
    submissionDate: '08/04/2027',
  },
  {
    id: 'assign-2-u5b',
    assignmentNumber: 2,
    unitRoman: 'V',
    unitNumber: 5,
    problemStatement:
      'A healthcare organization plans to deploy a Generative AI application for generating patient information summaries, supporting medical documentation and creating educational content. Evaluate the proposed application using performance, usability, accuracy, privacy and deployment criteria. Recommend suitable measures for responsible implementation.',
    coMapped: 'CO5',
    bloomsLevel: 'V',
    submissionDate: '08/04/2027',
  },
];

export const THEORY_QUIZZES: TheoryQuizItem[] = [
  {
    id: 'official-quiz-1',
    quizNumber: 1,
    title: 'Quiz 1 — Units I, II & III',
    unitsCovered: [1, 2, 3],
    coMapped: 'CO1, CO2, CO3',
    scheduledDate: '26/02/2027',
    url: 'https://docs.google.com/spreadsheets/d/1mgcfNce5USW5hFFeaCT4oEVTKFKFI6fGlzemMqSgDSA/edit?usp=sharing',
    verificationStatus: 'verified_from_pdf',
    sourceNote: 'Linked directly from Section 17 of the course file (sheet name references CSE4013).',
  },
  {
    id: 'official-quiz-2',
    quizNumber: 2,
    title: 'Quiz 2 — Units III, IV & V',
    unitsCovered: [3, 4, 5],
    coMapped: 'CO3, CO4 (CO5 in Assessment Plan)',
    scheduledDate: '10/04/2027',
    url: 'https://docs.google.com/spreadsheets/d/1qloMDsbgMlEcN_fGAfIIGJS51u2lcDcZNTpz4mJbJy4/edit?usp=sharing',
    verificationStatus: 'verified_from_pdf',
    sourceNote: 'Linked directly from Section 17 of the course file (Section 17 lists CO 3, 4 while Section 8 Assessment Plan lists CO3, CO4, CO5).',
  },
];

export const THEORY_CASE_STUDIES: CaseStudyItem[] = [
  {
    id: 'cs-gan-image',
    title: 'GAN-Based Synthetic Image Generation',
    unitsCovered: [2, 3, 4],
    unitLabel: 'Unit II–IV',
    learningObjective:
      'Design and implement a Generative Adversarial Network (GAN) consisting of a Generator and Discriminator to generate synthetic images. Evaluate the generated outputs and analyze challenges such as mode collapse and training instability.',
    coMapped: 'CO2, CO4',
    toolsAndStack: 'Python, TensorFlow / PyTorch',
    url: null,
  },
  {
    id: 'cs-transformer-chatbot',
    title: 'Transformer-Based Intelligent Chatbot',
    unitsCovered: [2, 5],
    unitLabel: 'Unit II, V',
    learningObjective:
      'Develop a text-based chatbot using Transformer architecture and attention mechanisms. Apply suitable text-generation techniques to generate contextually relevant responses, and evaluate its performance, accuracy and usability in handling user queries.',
    coMapped: 'CO2, CO5',
    toolsAndStack: 'Python, Hugging Face Transformers',
    url: null,
  },
];

export const THEORY_MINI_PROJECTS: MiniProjectItem[] = [
  {
    id: 'mp-gan-system',
    title: 'GAN-Based Image Generation System',
    objective:
      'Develop an image generation system using Generative Adversarial Networks (GANs). Implement Generator and Discriminator networks, train the model on an image dataset, and evaluate the quality of generated images. Analyze challenges such as mode collapse and training instability.',
    teamSize: '2–3 Students',
    duration: '4 Weeks',
    coMapped: 'CO2, CO4',
    unitsCovered: [2, 4],
    evaluationCriteria: [
      { criterion: 'Problem Definition', weight: '10%' },
      { criterion: 'Model Design', weight: '20%' },
      { criterion: 'Implementation', weight: '30%' },
      { criterion: 'Testing and Evaluation', weight: '20%' },
      { criterion: 'Documentation', weight: '10%' },
      { criterion: 'Presentation & Viva', weight: '10%' },
    ],
  },
  {
    id: 'mp-transformer-text',
    title: 'Transformer-Based Text Generation Application',
    objective:
      'Develop a text generation application using a pre-trained Transformer model. Apply suitable text preprocessing and Transformer-based text-generation techniques to generate meaningful and contextually relevant responses. Evaluate the generated content based on relevance, accuracy and usability.',
    teamSize: '2–3 Students',
    duration: '4 Weeks',
    coMapped: 'CO2, CO5',
    unitsCovered: [2, 5],
    evaluationCriteria: [
      { criterion: 'Problem Definition', weight: '10%' },
      { criterion: 'Model Selection and Design', weight: '20%' },
      { criterion: 'Implementation', weight: '30%' },
      { criterion: 'Testing and Evaluation', weight: '20%' },
      { criterion: 'Documentation', weight: '10%' },
      { criterion: 'Presentation & Viva', weight: '10%' },
    ],
  },
];

export const SYLLABUS_TEXTBOOKS: SyllabusTextbook[] = [
  {
    id: 'tb-chakraborty',
    title: 'Artificial Intelligence & Generative AI for Beginners',
    authors: 'Utpal Chakraborty et al.',
    publisherAndYear: 'BPB Publications, 2023',
    type: 'Text Book',
    url: null,
  },
  {
    id: 'tb-bahree',
    title: 'Generative AI in Action',
    authors: 'Amit Bahree',
    publisherAndYear: 'Manning Publications, 2024',
    type: 'Text Book',
    url: null,
  },
  {
    id: 'tb-dhamani',
    title: 'Introduction to Generative AI',
    authors: 'Numa Dhamani & Maggie Engler',
    publisherAndYear: 'Manning Publications, 2024',
    type: 'Reference Book',
    url: null,
  },
];

export const SAMPLE_QUESTION_PAPER_TEMPLATE = {
  institution: 'Chandigarh Engineering College, Jhanjeri, Mohali (An Autonomous Institute under UGC Act)',
  examTitle: 'Theory Examination – I (FAT / SAT / ESE Template)',
  course: 'B.Tech',
  semester: 'VI',
  branch: 'CS(DS)',
  subject: 'Generative AI',
  sourceSubjectCode: 'CSE 4013',
  codeDiscrepancyNote:
    'The sample paper template in Section 18 (p. 24) prints subject code "CSE 4013" and "UPTO 2023 BATCH" instead of "CSE407" / "2026–2027". Flagged for faculty confirmation.',
  timeAllowed: '1.5 Hours',
  maxMarks: 24,
  sections: [
    {
      name: 'Section A',
      rule: 'Mandatory. Each question carries 1 mark (4 short statements: Q.1 a–d).',
      distribution: '1 × 4 = 4 Marks',
    },
    {
      name: 'Section B',
      rule: 'Attempt all questions. Each question carries 4 marks (Q.2, Q.3, Q.4).',
      distribution: '4 × 3 = 12 Marks',
    },
    {
      name: 'Section C',
      rule: 'Attempt any ONE question. Each question carries 8 marks (Q.5 with internal choice).',
      distribution: '8 × 1 = 8 Marks',
    },
  ],
};

export const PYQ_MODEL_PAPER = {
  institution: 'RV College of Engineering (Autonomous Institution affiliated to VTU)',
  title: 'VI Semester — Model Question Paper: Generative Artificial Intelligence [IS355TBC]',
  scheme: '2022 Scheme (Included in Section 24 as Benchmark Top-100 NIRF University Paper)',
  timeAllowed: '03 Hours',
  maxMarks: 100,
  instructions: [
    'Answer all questions from Part A. Part A questions should be answered in the first three pages of the answer book only.',
    'Answer FIVE full questions from Part B. In Part B, Question 2 is compulsory. Answer any one full question from 3 & 4, 5 & 6, 7 & 8, and 9 & 10.',
  ],
  partA: [
    { code: '1.1', text: 'In which situation would a generative model be preferred over a discriminative one? Give an example.', marks: 2 },
    { code: '1.2', text: 'List two limitations of LLMs when dealing with specialized or domain-specific knowledge.', marks: 2 },
    { code: '1.3', text: 'What key feature distinguishes a Variational Autoencoder (VAE) from a traditional autoencoder?', marks: 2 },
    { code: '1.4', text: 'In a Variational Autoencoder (VAE), what is the role of the probabilistic layer between the encoder and decoder?', marks: 2 },
    { code: '1.5', text: 'How does reconstruction loss guide the learning process in an autoencoder?', marks: 2 },
    { code: '1.6', text: 'How does the latent space of a VAE differ from that of a traditional autoencoder?', marks: 2 },
    { code: '1.7', text: 'Why is the U-Net architecture used in the Generator of a Cycle GAN?', marks: 2 },
    { code: '1.8', text: 'What makes Cycle GANs suitable for unpaired image-to-image translation?', marks: 2 },
    { code: '1.9', text: 'How is content loss computed in Neural Style Transfer?', marks: 2 },
    { code: '1.10', text: 'Why is the reparameterization trick important in training diffusion models?', marks: 2 },
  ] as PyqQuestion[],
  partB: [
    {
      unitLabel: 'Unit I (Compulsory)',
      questions: [
        {
          questionNumber: 2,
          parts: [
            { label: 'A', text: 'Define generative modeling and explain how it differs from discriminative modeling. Provide one real-world application of each.', marks: 8 },
            { label: 'B', text: 'List and explain four major limitations or risks associated with the deployment of LLMs in real-world applications.', marks: 8 },
          ],
        },
      ],
    },
    {
      unitLabel: 'Unit II (Answer Q3 OR Q4)',
      questions: [
        {
          questionNumber: 3,
          parts: [
            { label: 'A', text: 'Describe the structure of a basic autoencoder. How does it compress and reconstruct data?', marks: 8 },
            { label: 'B', text: 'Illustrate the significance of latent space in VAEs using face morphing as an example.', marks: 8 },
          ],
        },
        {
          questionNumber: 4,
          orGroup: true,
          parts: [
            { label: 'A', text: 'Derive and explain the loss function used in VAEs, highlighting the role of KL divergence and reconstruction loss.', marks: 8 },
            { label: 'B', text: 'Illustrate the training process of a VAE. Explain the role of the encoder, decoder, and the loss function.', marks: 8 },
          ],
        },
      ],
    },
    {
      unitLabel: 'Unit III (Answer Q5 OR Q6)',
      questions: [
        {
          questionNumber: 5,
          parts: [
            { label: 'A', text: 'Explain the architecture and working of a Generative Adversarial Network (GAN). How do the Generator and Discriminator interact?', marks: 8 },
            { label: 'B', text: 'Describe the role and design of the generator and discriminator in Cycle GAN. How does Cycle GAN perform style transfer between two domains?', marks: 8 },
          ],
        },
        {
          questionNumber: 6,
          orGroup: true,
          parts: [
            { label: 'A', text: 'What is U-Net architecture, and why is it used in Cycle GAN generators? Describe its advantages.', marks: 8 },
            { label: 'B', text: 'Explain the three components of the Neural Style Transfer loss function: content loss, style loss, and total variation loss.', marks: 8 },
          ],
        },
      ],
    },
    {
      unitLabel: 'Unit IV (Answer Q7 OR Q8)',
      questions: [
        {
          questionNumber: 7,
          parts: [
            { label: 'A', text: 'Explain the forward diffusion process in Denoising Diffusion Models (DDMs). How does noise get added to the input data?', marks: 8 },
            { label: 'B', text: 'Describe the reparameterization trick and its importance in both VAEs and diffusion models.', marks: 8 },
          ],
        },
        {
          questionNumber: 8,
          orGroup: true,
          parts: [
            { label: 'A', text: 'What are Energy-Based Models? Describe their application using the MNIST dataset.', marks: 8 },
            { label: 'B', text: 'Define Energy-Based Models and explain how Langevin Dynamics is used for sampling from these models.', marks: 8 },
          ],
        },
      ],
    },
    {
      unitLabel: 'Unit V (Answer Q9 OR Q10)',
      questions: [
        {
          questionNumber: 9,
          parts: [
            { label: 'A', text: 'What are the principles of ethical AI design? Discuss challenges faced during the deployment of generative AI in real-world systems.', marks: 8 },
            { label: 'B', text: 'What are fairness metrics in AI? Describe statistical parity and equal opportunity with use cases.', marks: 8 },
          ],
        },
        {
          questionNumber: 10,
          orGroup: true,
          parts: [
            { label: 'A', text: 'Explain the concept of responsible AI and discuss frameworks for ensuring ethical deployment of generative AI systems.', marks: 8 },
            { label: 'B', text: 'Discuss different types of biases in AI systems. Explain how fairness can be quantified using metrics like statistical parity and disparate impact.', marks: 8 },
          ],
        },
      ],
    },
  ] as PyqUnitGroup[],
};

export const INNOVATIVE_TEACHING_PRACTICES: InnovativePractice[] = [
  {
    practice: 'Flipped Classroom',
    unitAndTopic: 'Unit I — Foundations of AI and Neural Networks',
    description: 'Students review introductory concepts of AI, neural networks, and Generative AI prior to classroom discussions.',
    outcomeImpact: 'Improves conceptual understanding and encourages active classroom participation.',
  },
  {
    practice: 'Case-Based Learning',
    unitAndTopic: 'Unit II — Advanced Neural Network Architectures',
    description: 'Case studies on GANs, VAEs, Transformers, and LSTM architectures connect theoretical concepts to real-world applications.',
    outcomeImpact: 'Enhances analytical skills and practical grasp of neural network architectures.',
  },
  {
    practice: 'Problem-Based Learning',
    unitAndTopic: 'Unit IV — Generative Adversarial Networks (GANs)',
    description: 'Students tackle problem-solving activities on GAN architecture, Generator–Discriminator dynamics, and training instability.',
    outcomeImpact: 'Strengthens problem-solving abilities and hands-on understanding of GAN design.',
  },
  {
    practice: 'Project-Based Learning',
    unitAndTopic: 'Unit V — Generative AI Applications',
    description: 'Students design and build focused Generative AI applications such as chatbots, text generators, and image generation systems.',
    outcomeImpact: 'Cultivates practical engineering skills, creativity, and deployment awareness.',
  },
];

export function getTheoryUnitBySlug(slug: string): TheoryUnit | undefined {
  return THEORY_UNITS.find((u) => u.slug === slug);
}

export function getTheoryUnitByNumber(unitNumber: number): TheoryUnit | undefined {
  return THEORY_UNITS.find((u) => u.unitNumber === unitNumber);
}

export function getTheoryLecturesByUnit(unitNumber: number): TheoryLecture[] {
  return THEORY_LECTURES.filter((l) => l.unitNumber === unitNumber);
}

export function getTheoryLectureByNumber(lectureNumber: number): TheoryLecture | undefined {
  return THEORY_LECTURES.find((l) => l.lectureNumber === lectureNumber);
}
