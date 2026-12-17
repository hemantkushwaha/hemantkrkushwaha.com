/**
 * Server-Side Authoritative Assessment Bank (NEVER imported in client React bundle!)
 *
 * Contains:
 * - 45 separate Theory Lecture Tests (CSE407 Lectures 1..45)
 * - 5 separate Theory Unit-End Tests (CSE407 Units I..V)
 * - 15 separate Laboratory Session Practical Assessments (CSE407P Labs 1..15)
 * - 1 optional Laboratory Capstone Assessment (CSE407P)
 *
 * Academic Integrity Guarantees:
 * 1. Stored strictly under `src/server/` so answer keys (`correctOptionIndex`)
 *    are NEVER shipped to client browser code.
 * 2. Every draft question is explicitly labeled `ai_assisted_draft` (never falsely
 *    marked as an official university exam question).
 * 3. Every assessment starts as `approvalStatus: 'pending_faculty_approval'` and
 *    `isPublished: false` until reviewed and approved by faculty.
 */

import type {
  AssessmentDefinition,
  AssessmentQuestion,
  QuestionSourceOrigin,
  QuestionType,
} from '../../types/lms.js';
import { THEORY_LECTURES, THEORY_UNITS } from '../../data/generativeAiTheoryData.js';
import { LAB_SESSIONS } from '../../data/generativeAiLabData.js';

interface QSpec {
  type: QuestionType;
  prompt: string;
  options: [string, string, string, string];
  correct: number;
  explanation: string;
  origin?: QuestionSourceOrigin;
  marks?: number;
}

function toQuestions(prefix: string, co: string, specs: QSpec[]): AssessmentQuestion[] {
  return specs.map((s, idx) => ({
    id: `${prefix}-q${idx + 1}`,
    questionOrder: idx + 1,
    questionType: s.type,
    prompt: s.prompt,
    options: [...s.options],
    correctOptionIndex: s.correct,
    marks: s.marks ?? 2,
    explanation: s.explanation,
    coMapped: co,
    sourceOrigin: s.origin ?? 'ai_assisted_draft',
    isApproved: false,
  }));
}

/**
 * Specific lecture-focused question specs for all 45 CSE407 lectures.
 * Each lecture's questions assess ONLY that lecture's topic, CO, and syllabus concepts.
 */
const LECTURE_SPECIFIC_SPECS: Record<number, QSpec[]> = {
  1: [
    {
      type: 'mcq',
      prompt: 'Which 1956 academic event is widely recognized as the formal founding conference of Artificial Intelligence as a research discipline?',
      options: ['The Dartmouth Summer Research Project on Artificial Intelligence', 'The ImageNet Large Scale Visual Recognition Challenge', 'The First Neural Information Processing Symposium', 'The Stanford Expert Systems Congress'],
      correct: 0,
      explanation: 'The 1956 Dartmouth Workshop organized by McCarthy, Minsky, Rochester, and Shannon coined the term Artificial Intelligence.',
    },
    {
      type: 'conceptual',
      prompt: 'How does symbolic (rule-based) AI fundamentally differ from modern learning-based AI systems?',
      options: ['Symbolic AI relies on explicit human-authored rules and logic, whereas learning-based AI infers patterns from data', 'Symbolic AI can only run on GPUs while learning-based AI runs on CPUs', 'Symbolic AI requires backpropagation while learning-based AI uses search trees', 'There is no structural difference between the two paradigms'],
      correct: 0,
      explanation: 'Classical symbolic AI encoded hand-crafted rules and knowledge bases, whereas ML/DL systems learn decision rules directly from training examples.',
    },
    {
      type: 'application',
      prompt: 'Which scenario best illustrates the containment relationship among AI, Machine Learning, and Deep Learning?',
      options: ['Deep Learning is a subset of Machine Learning, which in turn is a subset of Artificial Intelligence', 'Artificial Intelligence is a subset of Deep Learning', 'Machine Learning and Deep Learning are completely disjoint from AI', 'Deep Learning replaces all statistical Machine Learning and rule-based AI'],
      correct: 0,
      explanation: 'AI is the broadest field, ML is a data-driven subset of AI, and Deep Learning is a multi-layer neural network subset of ML.',
    },
  ],
  2: [
    {
      type: 'conceptual',
      prompt: 'What key shift enabled the Deep Learning revolution compared to classical Machine Learning?',
      options: ['Automatic hierarchical representation learning from raw data powered by GPUs and large datasets', 'Eliminating all training data in favor of hand-crafted if-else rules', 'Reducing neural networks to single-layer perceptrons', 'Replacing floating-point arithmetic with symbolic logic proofs'],
      correct: 0,
      explanation: 'Deep neural networks learn multi-level feature representations automatically, enabled by large-scale datasets and parallel GPU compute.',
    },
    {
      type: 'mcq',
      prompt: 'In classical Machine Learning workflows, which step typically required extensive domain-specific manual effort before training a classifier?',
      options: ['Feature engineering', 'GPU tensor core allocation', 'Tokenization with BPE', 'Self-attention head pruning'],
      correct: 0,
      explanation: 'Traditional ML models depended heavily on manually engineered features, whereas deep learning learns features end-to-end.',
    },
    {
      type: 'application',
      prompt: 'When an organization has only 150 clean tabular rows with clear domain columns, why might classical ML still be preferred over training a deep neural network from scratch?',
      options: ['Deep networks easily overfit small tabular datasets and require far more data and compute', 'Classical ML cannot process numerical columns', 'Deep networks cannot perform classification tasks', 'Classical ML always achieves 100% test accuracy'],
      correct: 0,
      explanation: 'Deep learning excels on high-dimensional, large-scale perceptual or sequential data; small tabular datasets often generalize better with simpler ML models.',
    },
  ],
  3: [
    {
      type: 'mcq',
      prompt: 'What is the core principle of Transfer Learning?',
      options: ['Reusing knowledge (weights/representations) learned on a source task to improve learning on a related target task', 'Transferring raw training files over HTTP between servers', 'Training a network with randomly re-initialized weights after every epoch', 'Copying test labels directly into the training split'],
      correct: 0,
      explanation: 'Transfer learning adapts parameters learned on a large source dataset to a target domain, saving compute and labeled data.',
    },
    {
      type: 'conceptual',
      prompt: 'When using a pre-trained model as a fixed feature extractor versus full fine-tuning, what is the primary difference?',
      options: ['Feature extraction freezes pre-trained backbone weights and trains only the new head, while fine-tuning also updates backbone weights', 'Feature extraction deletes all hidden layers before training', 'Fine-tuning never uses gradient descent', 'Feature extraction requires a larger dataset than training from scratch'],
      correct: 0,
      explanation: 'Freezing the backbone prevents overfitting on very small target datasets; fine-tuning adapts deeper layers with a small learning rate.',
    },
    {
      type: 'application',
      prompt: 'A medical clinic has 600 labeled chest X-rays. Which strategy best applies Transfer Learning?',
      options: ['Initialize from a pre-trained vision backbone, freeze early general edge/texture layers, and fine-tune upper layers with a low learning rate', 'Train a 100-layer neural network from random weights for 500 epochs', 'Discard all pretrained weights and train only on 10 images', 'Use a random forest on raw pixel coordinates without preprocessing'],
      correct: 0,
      explanation: 'Early layers capture universal visual primitives; adapting upper layers with a small learning rate maximizes generalization on small medical datasets.',
    },
  ],
  4: [
    {
      type: 'mcq',
      prompt: 'Which milestone replaced sparse one-hot word vectors with dense low-dimensional semantic vectors learned from context?',
      options: ['Distributed word embeddings such as Word2Vec and GloVe', 'Regular expression pattern matching', 'ASCII character lookup tables', 'Rule-based context-free grammars'],
      correct: 0,
      explanation: 'Word2Vec and GloVe mapped words into dense continuous spaces where semantic similarity corresponds to vector proximity.',
    },
    {
      type: 'conceptual',
      prompt: 'What limitation of static word embeddings (like Word2Vec) motivated contextual Neural NLP models?',
      options: ['Static embeddings assign a single vector per word regardless of polysemous context (e.g., river bank vs. financial bank)', 'Static embeddings require billion-GPU clusters for inference', 'Static embeddings only work on numeric digits', 'Static embeddings cannot measure cosine similarity'],
      correct: 0,
      explanation: 'Contextual models compute token representations dynamically based on surrounding words in a sentence.',
    },
    {
      type: 'application',
      prompt: 'Order the historical evolution of Neural NLP representations from earliest to most recent:',
      options: ['Bag-of-Words / TF-IDF → Static Word Embeddings → RNN/Seq2Seq → Attention & Pre-trained Transformers', 'Pre-trained Transformers → Bag-of-Words → Word2Vec → RNNs', 'RNNs → Bag-of-Words → Transformers → Word2Vec', 'Word2Vec → Bag-of-Words → Context-Free Grammars → RNNs'],
      correct: 0,
      explanation: 'Neural NLP progressed from sparse bag-of-words counts to static dense embeddings, recurrent sequence models, and contextual Transformers.',
    },
  ],
  5: [
    {
      type: 'mcq',
      prompt: 'Which three layer types form the canonical architecture of a feedforward Artificial Neural Network (ANN)?',
      options: ['Input layer, one or more hidden layers, and output layer', 'Kernel layer, cache layer, and socket layer', 'Encoding layer, SQL layer, and rendering layer', 'Tokenizer layer, compiler layer, and storage layer'],
      correct: 0,
      explanation: 'Feedforward ANNs route features from an input layer through hidden transformation layers to an output layer.',
    },
    {
      type: 'conceptual',
      prompt: 'Why is a single-layer perceptron unable to solve the XOR classification problem?',
      options: ['XOR is not linearly separable, so at least one non-linear hidden layer is required', 'XOR requires negative image pixels', 'Single-layer perceptrons cannot accept binary inputs', 'XOR has infinitely many output classes'],
      correct: 0,
      explanation: 'A single perceptron draws only one linear hyperplane; multi-layer networks with non-linear activations solve non-linearly separable problems like XOR.',
    },
    {
      type: 'numerical',
      prompt: 'A fully connected layer receives 4 input features and has 3 neurons (each with a bias term). How many learnable parameters does this layer contain?',
      options: ['15 parameters (4 × 3 weights + 3 biases)', '12 parameters (4 × 3 weights only)', '7 parameters (4 + 3)', '16 parameters (4 × 4)'],
      correct: 0,
      explanation: 'Each of the 3 neurons has 4 input weights plus 1 bias: (4 × 3) + 3 = 15 learnable parameters.',
    },
  ],
  6: [
    {
      type: 'conceptual',
      prompt: 'What happens if every hidden layer in a deep ANN uses purely linear activation functions f(z) = z?',
      options: ['The entire deep network collapses mathematically into a single equivalent linear transformation', 'The network gains infinite non-linear capacity', 'Backpropagation stops requiring a loss function', 'Weights automatically converge to zero in one step'],
      correct: 0,
      explanation: 'A composition of linear functions is still linear; non-linear activations (ReLU, sigmoid, tanh) are essential for learning non-linear mappings.',
    },
    {
      type: 'mcq',
      prompt: 'What is the primary role of a bias term b in an artificial neuron computing a = σ(w·x + b)?',
      options: ['It shifts the activation threshold independently of the input vector x', 'It forces all input features to be positive', 'It replaces the need for weight matrices', 'It measures validation accuracy'],
      correct: 0,
      explanation: 'The bias allows the decision boundary to shift away from the origin.',
    },
    {
      type: 'numerical',
      prompt: 'Given input x = [2, -1], weights w = [0.5, 1.0], bias b = 0.5, and ReLU activation f(z) = max(0, z), what is the neuron output?',
      options: ['0.5', '0.0', '2.5', '-0.5'],
      correct: 0,
      explanation: 'z = (2 × 0.5) + (-1 × 1.0) + 0.5 = 1.0 - 1.0 + 0.5 = 0.5; ReLU(0.5) = 0.5.',
    },
  ],
  7: [
    {
      type: 'mcq',
      prompt: 'Which sequence correctly represents one standard iteration of ANN training?',
      options: ['Forward pass → Compute loss → Backward pass (gradients) → Update weights', 'Update weights → Compute loss → Forward pass → Initialize data', 'Backward pass → Forward pass → Discard loss → Test split', 'Initialize weights → Evaluate test set → Freeze gradients → Forward pass'],
      correct: 0,
      explanation: 'Training predicts via forward propagation, measures error via the loss function, computes gradients via backpropagation, and updates weights with an optimizer.',
    },
    {
      type: 'conceptual',
      prompt: 'Why should ANN weights NOT all be initialized to identical zeros before training?',
      options: ['Symmetry causes every neuron in a layer to compute identical gradients and never specialize', 'Zero weights cause division-by-zero in ReLU', 'Bias terms cannot be added to zero weights', 'Zero initialization turns classification into clustering'],
      correct: 0,
      explanation: 'Random symmetry-breaking initialization (e.g., Xavier/He) ensures neurons learn distinct features.',
    },
    {
      type: 'application',
      prompt: 'If training loss decreases steadily across epochs while validation loss starts rising sharply, what is occurring?',
      options: ['Overfitting to the training set', 'Underfitting due to insufficient model capacity', 'Data normalization failure only', 'Perfect generalization'],
      correct: 0,
      explanation: 'Diverging validation loss while training loss falls is the classic signature of overfitting.',
    },
  ],
  8: [
    {
      type: 'mcq',
      prompt: 'Which pair consists strictly of model PARAMETERS (learned automatically during training) rather than hyperparameters?',
      options: ['Layer weights and neuron biases', 'Learning rate and batch size', 'Number of hidden layers and dropout rate', 'Epoch count and optimizer choice'],
      correct: 0,
      explanation: 'Weights and biases are optimized from data; learning rate, batch size, architecture depth, and epochs are hyperparameters set before training.',
    },
    {
      type: 'conceptual',
      prompt: 'What typically happens when the learning rate hyperparameter is set excessively high?',
      options: ['Weight updates overshoot minima, causing unstable oscillating or diverging loss', 'Training always converges faster to the global minimum', 'All gradients automatically become zero', 'Batch size doubles automatically'],
      correct: 0,
      explanation: 'An overly large step size causes gradient descent to bounce past or diverge from low-loss regions.',
    },
    {
      type: 'application',
      prompt: 'Which dataset split should be used to tune hyperparameters like learning rate and hidden layer width?',
      options: ['The validation set, keeping the test set untouched for final unbiased evaluation', 'The final test set on every trial', 'Only a single training sample', 'Unlabeled production logs without ground truth'],
      correct: 0,
      explanation: 'Tuning hyperparameters on the test set leaks test information and biases generalization estimates.',
    },
  ],
  9: [
    {
      type: 'mcq',
      prompt: 'Which fundamental calculus theorem underpins the backpropagation algorithm for computing multi-layer gradients?',
      options: ['The Chain Rule of differentiation', 'The Binomial Theorem', 'Bayes Inversion Lemma', 'L’Hôpital’s Rule'],
      correct: 0,
      explanation: 'Backpropagation applies the chain rule recursively from the output loss backward through each layer.',
    },
    {
      type: 'numerical',
      prompt: 'If current weight w = 1.2, learning rate η = 0.1, and computed gradient ∂L/∂w = 2.0, what is the updated weight w_new under gradient descent?',
      options: ['1.0', '1.4', '0.8', '1.2'],
      correct: 0,
      explanation: 'w_new = w - η · (∂L/∂w) = 1.2 - (0.1 × 2.0) = 1.0.',
    },
    {
      type: 'conceptual',
      prompt: 'Why can deep networks using sigmoid activations suffer from vanishing gradients during backpropagation?',
      options: ['The maximum derivative of sigmoid is 0.25, so multiplying many small derivatives shrinks early-layer gradients toward zero', 'Sigmoid outputs are unbounded positive integers', 'Sigmoid has no derivative at z = 0', 'Sigmoid forces weights to grow exponentially every epoch'],
      correct: 0,
      explanation: 'Because σ\'(z) ≤ 0.25 everywhere, chained products across deep layers shrink exponentially.',
    },
  ],
  10: [
    {
      type: 'numerical',
      prompt: 'For squared error loss L = 0.5 · (y_hat - y)² with prediction y_hat = 0.8 and target y = 1.0, what is ∂L/∂y_hat?',
      options: ['-0.2', '0.2', '0.02', '-0.4'],
      correct: 0,
      explanation: '∂L/∂y_hat = (y_hat - y) = 0.8 - 1.0 = -0.2.',
    },
    {
      type: 'application',
      prompt: 'During training consolidation, a student notices training loss stays completely flat from epoch 1 with sigmoid activations and large initial weights. What is the most likely cause?',
      options: ['Saturated sigmoid neurons producing near-zero gradients', 'Excessive test-set accuracy', 'Too few output classes', 'Overly small batch normalization epsilon'],
      correct: 0,
      explanation: 'Large pre-activations push sigmoid into flat saturation tails where derivatives vanish.',
    },
    {
      type: 'conceptual',
      prompt: 'How do forward propagation and backpropagation complement each other during ANN training?',
      options: ['Forward propagation computes activations and loss; backpropagation reuses cached activations to compute weight gradients efficiently', 'Backpropagation generates predictions while forward propagation updates weights', 'Both compute identical matrices in reverse order', 'Forward propagation is only used during testing'],
      correct: 0,
      explanation: 'Intermediate activations stored during the forward pass are required to evaluate local derivatives during the backward pass.',
    },
  ],
  11: [
    {
      type: 'conceptual',
      prompt: 'Why do Convolutional Neural Networks (CNNs) outperform standard dense MLPs on high-resolution image tasks?',
      options: ['Weight sharing and local receptive fields exploit spatial translation invariance with far fewer parameters', 'CNNs eliminate activation functions entirely', 'MLPs cannot accept numeric arrays', 'CNNs do not require backpropagation'],
      correct: 0,
      explanation: 'Convolutional kernels share weights across spatial locations, capturing local hierarchies efficiently.',
    },
    {
      type: 'mcq',
      prompt: 'What is meant by an architecture’s "inductive bias" in deep learning?',
      options: ['Structural assumptions built into the architecture (e.g., spatial locality in CNNs, sequential order in RNNs) that guide generalization', 'Unfair societal discrimination in training labels', 'The scalar bias parameter b of the final neuron', 'Hardware voltage drift in GPUs'],
      correct: 0,
      explanation: 'Architectural inductive biases encode domain structure (grid locality, sequence recurrence, permutation equivariance).',
    },
    {
      type: 'application',
      prompt: 'Which architecture family is best suited for learning compressed latent representations for image denoising?',
      options: ['Autoencoders', 'Linear Regression', 'K-Means without features', 'Decision Stumps'],
      correct: 0,
      explanation: 'Autoencoders compress inputs through a bottleneck encoder and reconstruct clean outputs via a decoder.',
    },
  ],
  12: [
    {
      type: 'conceptual',
      prompt: 'How does a generative model fundamentally differ from a discriminative model?',
      options: ['Generative models learn the data distribution P(X) or joint P(X, Y) to synthesize new samples, while discriminative models learn decision boundaries P(Y|X)', 'Discriminative models generate images while generative models only classify numbers', 'Generative models never use neural networks', 'Discriminative models always require latent Gaussian noise'],
      correct: 0,
      explanation: 'Generative models model how data is generated so new plausible samples can be drawn; discriminative models separate classes given inputs.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'In which task would a generative model clearly be preferred over a discriminative classifier?',
      options: ['Synthesizing realistic product images from text descriptions', 'Predicting whether an email is spam or not spam', 'Classifying an MNIST digit into classes 0–9', 'Estimating house price from square footage'],
      correct: 0,
      explanation: 'Synthesizing novel media requires modeling the underlying data distribution rather than a classification boundary.',
      origin: 'official_course_material',
    },
    {
      type: 'mcq',
      prompt: 'Which trio represents the foundational Generative AI model families introduced in CSE407 Unit II?',
      options: ['GANs, Variational Autoencoders (VAEs), and Transformers', 'Bubble Sort, Merge Sort, and Quick Sort', 'TCP, UDP, and HTTP', 'SQL Joins, Indexes, and Triggers'],
      correct: 0,
      explanation: 'Unit II introduces GANs, VAEs, and Transformers (alongside Attention and LSTMs) as core generative and advanced architectures.',
    },
  ],
  13: [
    {
      type: 'mcq',
      prompt: 'In a Generative Adversarial Network (GAN), what are the two competing neural networks called?',
      options: ['Generator and Discriminator', 'Encoder and Tokenizer', 'Classifier and Regressor', 'Retriever and Reranker'],
      correct: 0,
      explanation: 'The Generator synthesizes fake samples from random noise while the Discriminator distinguishes real data from generated samples.',
    },
    {
      type: 'conceptual',
      prompt: 'What input does a standard unconditional GAN Generator receive to produce diverse synthetic samples?',
      options: ['A random latent noise vector z sampled from a simple prior distribution (e.g., Gaussian)', 'The ground-truth test labels', 'The Discriminator’s weights directly', 'A fixed constant zero vector'],
      correct: 0,
      explanation: 'Sampling different latent vectors z allows the Generator to map noise into varied outputs.',
    },
    {
      type: 'application',
      prompt: 'Why is GAN training described as an adversarial two-player game?',
      options: ['The Generator improves by fooling the Discriminator while the Discriminator improves by detecting generated samples', 'Two users compete to label images faster', 'The network randomly drops half of its layers each epoch', 'Training alternates between CPU and GPU'],
      correct: 0,
      explanation: 'Both networks optimize opposing objectives until generated outputs resemble real data.',
    },
  ],
  14: [
    {
      type: 'conceptual',
      prompt: 'What key feature distinguishes a Variational Autoencoder (VAE) from a traditional deterministic autoencoder?',
      options: ['A VAE encodes each input into parameters (mean μ and variance σ²) of a probability distribution in latent space rather than a single fixed point', 'A VAE removes the decoder network completely', 'A VAE uses no loss function during training', 'A VAE only works on text tokens'],
      correct: 0,
      explanation: 'Probabilistic latent encoding regularizes the latent space so arbitrary samples drawn from the prior decode into coherent outputs.',
      origin: 'official_course_material',
    },
    {
      type: 'mcq',
      prompt: 'What are the two terms combined in the standard VAE training objective (ELBO loss)?',
      options: ['Reconstruction loss and Kullback–Leibler (KL) divergence', 'Adversarial minimax loss and hinge loss', 'Cross-entropy and cosine similarity only', 'L1 sparsity and BLEU score'],
      correct: 0,
      explanation: 'Reconstruction loss ensures faithful decoding while KL divergence regularizes the approximate posterior toward a standard normal prior.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'Why is the reparameterization trick (z = μ + σ ⊙ ε, ε ~ N(0, I)) necessary when training a VAE?',
      options: ['It isolates randomness in ε so gradients can flow smoothly through μ and σ via backpropagation', 'It doubles the resolution of decoded images', 'It removes the need for a decoder network', 'It prevents KL divergence from being computed'],
      correct: 0,
      explanation: 'Direct stochastic sampling blocks gradient flow; reparameterizing z makes differentiation with respect to encoder parameters exact.',
      origin: 'official_course_material',
    },
  ],
  15: [
    {
      type: 'mcq',
      prompt: 'How does the Transformer architecture inject token order information when it eliminates recurrence (RNNs)?',
      options: ['By adding positional encodings to token embeddings', 'By reversing the input sequence every layer', 'By using 2D convolutional pooling', 'Transformers cannot represent word order'],
      correct: 0,
      explanation: 'Self-attention is permutation-equivariant, so sinusoidal or learned positional encodings provide sequence order.',
    },
    {
      type: 'conceptual',
      prompt: 'What major computational advantage do Transformers have over RNNs during training?',
      options: ['All tokens in a sequence can be processed in parallel across attention layers rather than strictly step-by-step', 'Transformers require zero matrix multiplications', 'Transformers need no training data', 'Transformers have O(1) memory regardless of sequence length'],
      correct: 0,
      explanation: 'Parallel token processing enables efficient scaling on modern GPUs/TPUs.',
    },
    {
      type: 'application',
      prompt: 'Which two stabilization components wrap each sub-layer (attention and feed-forward) in a standard Transformer block?',
      options: ['Residual (skip) connections and Layer Normalization', 'Max pooling and K-means clustering', 'Weight clipping and AdaIN', 'Bagging and boosting'],
      correct: 0,
      explanation: 'Residual connections preserve gradient flow and LayerNorm stabilizes activations across deep stacks.',
    },
  ],
  16: [
    {
      type: 'conceptual',
      prompt: 'What core limitation of classic encoder–decoder Seq2Seq models did the Attention mechanism directly solve?',
      options: ['Compressing an entire variable-length source sequence into a single fixed-size context vector bottleneck', 'Inability to process English ASCII text', 'Lack of softmax functions in PyTorch', 'Inability to use cross-entropy loss'],
      correct: 0,
      explanation: 'Attention allows the decoder to dynamically attend to all encoder states rather than relying on one fixed bottleneck vector.',
    },
    {
      type: 'mcq',
      prompt: 'In self-attention, what does each token attend to when computing its updated contextual representation?',
      options: ['All tokens (including itself) within the same sequence, weighted by learned compatibility scores', 'Only the immediately preceding token', 'Only punctuation symbols', 'Randomly selected tokens from unrelated documents'],
      correct: 0,
      explanation: 'Self-attention links any two positions in a sequence directly in constant path length.',
    },
    {
      type: 'application',
      prompt: 'In the sentence "The trophy did not fit in the suitcase because it was too big," how does self-attention help disambiguate "it"?',
      options: ['Attention weights strongly link the representation of "it" to "trophy" based on contextual compatibility', 'It deletes pronouns before encoding', 'It counts total characters in the sentence', 'It replaces "it" with the first word alphabetically'],
      correct: 0,
      explanation: 'Dynamic attention weights capture long-range coreference relationships across tokens.',
    },
  ],
  17: [
    {
      type: 'mcq',
      prompt: 'What is the exact formula for Scaled Dot-Product Attention?',
      options: ['softmax((Q K^T) / √d_k) V', 'softmax(Q + K + V)', 'ReLU((Q · V) / d_k) K', 'sigmoid(Q K^T V)'],
      correct: 0,
      explanation: 'Queries Q and Keys K compute similarity scores scaled by 1/√d_k before softmax weighting Values V.',
    },
    {
      type: 'numerical',
      prompt: 'If key dimension d_k = 64 in Scaled Dot-Product Attention, by what factor are raw QK^T dot products divided before softmax?',
      options: ['8 (since √64 = 8)', '64', '32', '4'],
      correct: 0,
      explanation: 'Scaling divides by √d_k = √64 = 8 to prevent dot products from growing large and saturating softmax gradients.',
    },
    {
      type: 'conceptual',
      prompt: 'Why does Multi-Head Attention use multiple parallel attention heads instead of a single large attention head?',
      options: ['Different heads can jointly attend to distinct syntactic, positional, and semantic relationships in parallel subspaces', 'Multiple heads reduce the need for positional encoding', 'Single-head attention cannot use softmax', 'Multi-head attention removes Value matrices'],
      correct: 0,
      explanation: 'Projecting into h subspaces lets each head specialize in different dependency patterns before concatenating outputs.',
    },
  ],
  18: [
    {
      type: 'mcq',
      prompt: 'Which three gates regulate information flow in a standard Long Short-Term Memory (LSTM) cell?',
      options: ['Forget gate, Input gate, and Output gate', 'Query gate, Key gate, and Value gate', 'Generator gate, Critic gate, and Noise gate', 'Scale gate, Shift gate, and Clip gate'],
      correct: 0,
      explanation: 'Forget, input, and output gates control what to erase, write, and expose from the LSTM cell state.',
    },
    {
      type: 'conceptual',
      prompt: 'How does the LSTM cell state mitigate the vanishing gradient problem of vanilla RNNs?',
      options: ['It provides an additive linear highway across time steps regulated by gates rather than repeated squashing multiplications', 'It removes time dependencies altogether', 'It freezes all recurrent weights at 1.0', 'It replaces hidden states with 2D convolutions'],
      correct: 0,
      explanation: 'Additive cell-state updates allow gradients to propagate across long sequences without decaying exponentially.',
    },
    {
      type: 'application',
      prompt: 'When an LSTM processes a paragraph and encounters a new subject/topic, which gate primarily discards obsolete context from the cell state?',
      options: ['The Forget gate', 'The Output gate', 'The Softmax classifier', 'The Embedding lookup table'],
      correct: 0,
      explanation: 'Values close to 0 in the forget gate suppress outdated cell-state memory.',
    },
  ],
  19: [
    {
      type: 'application',
      prompt: 'An e-commerce company wants to generate rich product descriptions conditioned on product specs and user search queries. Which architecture is most suitable?',
      options: ['A Transformer architecture leveraging self-attention and cross-attention', 'A single-layer perceptron', 'An unconditional DCGAN', 'A K-nearest-neighbor classifier'],
      correct: 0,
      explanation: 'Transformers excel at conditional sequence-to-sequence text generation and long-range semantic modeling.',
    },
    {
      type: 'application',
      prompt: 'Which architecture is best suited for smooth latent-space interpolation (such as face morphing) with explicit likelihood regularization?',
      options: ['Variational Autoencoder (VAE)', 'Vanilla decision tree', 'Hard-coded Markov chain', 'Support Vector Machine'],
      correct: 0,
      explanation: 'VAEs enforce a continuous, structured latent space well-suited for smooth interpolation.',
    },
    {
      type: 'conceptual',
      prompt: 'Why might a lightweight LSTM still be chosen over a massive Transformer on a tiny edge sensor with strict sequential streaming constraints?',
      options: ['LSTMs maintain a constant-size recurrent state per step with low memory overhead on short edge streams', 'LSTMs always achieve higher accuracy than all Transformers on every benchmark', 'Transformers cannot process floating-point numbers', 'LSTMs require zero weights'],
      correct: 0,
      explanation: 'Streaming recurrent updates use O(1) memory per step, making compact LSTMs practical for constrained embedded time-series.',
    },
  ],
  20: [
    {
      type: 'conceptual',
      prompt: 'Comparing GANs and VAEs for image synthesis, what is a classic trade-off?',
      options: ['GANs often produce sharper images but are harder to stabilize, whereas VAEs train stably with explicit likelihood bounds but can produce blurrier reconstructions', 'VAEs always suffer mode collapse while GANs never do', 'GANs cannot generate images while VAEs only generate text', 'Both optimize identical loss functions'],
      correct: 0,
      explanation: 'Adversarial losses sharpen perceptual detail at the expense of stability; pixel-wise VAE reconstruction losses stabilize training but tend to average fine details.',
    },
    {
      type: 'conceptual',
      prompt: 'Comparing Transformers and LSTMs on long-document modeling, why do Transformers generally capture long-range dependencies better?',
      options: ['Direct pairwise self-attention connects distant tokens in O(1) path steps instead of passing through O(n) sequential recurrences', 'Transformers ignore tokens beyond position 5', 'LSTMs cannot process text', 'Transformers have zero memory complexity'],
      correct: 0,
      explanation: 'Short direct attention paths avoid sequential information dilution over long contexts.',
    },
    {
      type: 'application',
      prompt: 'Which matrix accurately matches Model Family → Primary Training Mechanism?',
      options: ['GAN: Adversarial minimax · VAE: Reconstruction + KL · Transformer: Self-attention sequence modeling · LSTM: Gated recurrence', 'GAN: KL divergence only · VAE: Gated recurrence · Transformer: Adversarial minimax · LSTM: Multi-head attention', 'GAN: Gated recurrence · VAE: Self-attention · Transformer: Reconstruction only · LSTM: Minimax', 'All four rely exclusively on unsupervised k-means'],
      correct: 0,
      explanation: 'Each architecture family is defined by its distinct objective and inductive structure.',
    },
  ],
  21: [
    {
      type: 'mcq',
      prompt: 'According to Bayes’ Theorem, how is the posterior probability P(A|B) expressed?',
      options: ['P(A|B) = [P(B|A) · P(A)] / P(B)', 'P(A|B) = P(A) + P(B)', 'P(A|B) = P(B|A) / P(A)', 'P(A|B) = P(A) · P(B)'],
      correct: 0,
      explanation: 'Bayes’ theorem relates posterior probability to likelihood times prior divided by marginal evidence.',
    },
    {
      type: 'numerical',
      prompt: 'For the dataset [2, 4, 6, 8], what are the arithmetic mean and population variance?',
      options: ['Mean = 5, Population Variance = 5', 'Mean = 5, Population Variance = 20', 'Mean = 4, Population Variance = 4', 'Mean = 6, Population Variance = 2.5'],
      correct: 0,
      explanation: 'Mean = (2+4+6+8)/4 = 5. Squared deviations: 9, 1, 1, 9 → sum 20 / 4 = 5.',
    },
    {
      type: 'conceptual',
      prompt: 'Why are probability and statistics foundational to Generative AI models?',
      options: ['Generative models learn underlying probability distributions over complex data so new plausible samples can be drawn', 'They are only used to format CSV file headers', 'Neural networks never output probabilities', 'Probability replaces linear algebra completely'],
      correct: 0,
      explanation: 'Modeling data distributions, sampling latent priors, and evaluating likelihoods all rest on probability theory.',
    },
  ],
  22: [
    {
      type: 'mcq',
      prompt: 'Which continuous probability distribution is most commonly chosen as the latent prior p(z) in VAEs and standard GANs?',
      options: ['Standard Normal (Gaussian) distribution N(0, I)', 'Discrete Poisson distribution', 'Geometric distribution', 'Hypergeometric distribution'],
      correct: 0,
      explanation: 'Isotropic Gaussian priors are smooth, easy to sample, and yield closed-form KL divergence in VAEs.',
    },
    {
      type: 'conceptual',
      prompt: 'Which probability distribution models a single binary trial with outcome 1 (probability p) or 0 (probability 1 − p)?',
      options: ['Bernoulli distribution', 'Gaussian distribution', 'Exponential distribution', 'Chi-square distribution'],
      correct: 0,
      explanation: 'A Bernoulli random variable models a single binary outcome, foundational to binary cross-entropy loss.',
    },
    {
      type: 'application',
      prompt: 'In an autoregressive language model predicting the next token across a vocabulary of 50,000 tokens via softmax, which distribution is parameterized at each step?',
      options: ['Categorical (multinoulli) distribution', 'Uniform continuous distribution', 'Student-t distribution', 'Beta distribution'],
      correct: 0,
      explanation: 'Softmax outputs a valid probability vector over discrete vocabulary tokens, defining a Categorical distribution.',
    },
  ],
  23: [
    {
      type: 'conceptual',
      prompt: 'What does Maximum Likelihood Estimation (MLE) seek when fitting parameters θ of a statistical or neural model?',
      options: ['Parameter values θ that maximize the probability (or log-probability) of observing the training data', 'Parameter values that maximize training error', 'Parameters closest to zero regardless of data', 'Random parameters sampled without inspecting data'],
      correct: 0,
      explanation: 'Minimizing negative log-likelihood (such as cross-entropy) is mathematically equivalent to Maximum Likelihood Estimation.',
    },
    {
      type: 'mcq',
      prompt: 'In hypothesis testing, what does a p-value less than the chosen significance level α (e.g., 0.05) indicate?',
      options: ['Sufficient statistical evidence to reject the null hypothesis at level α', 'Proof that the null hypothesis is 100% true', 'The model has zero variance', 'The sample size is invalid'],
      correct: 0,
      explanation: 'A small p-value shows the observed data would be unlikely under the null hypothesis.',
    },
    {
      type: 'application',
      prompt: 'Why is maximizing log-likelihood preferred computationally over directly maximizing the raw product of probabilities across N samples?',
      options: ['Log converts tiny probability products into numerically stable sums without floating-point underflow', 'Log eliminates all derivatives', 'Log turns negative numbers into probabilities', 'Log ignores half of the training dataset'],
      correct: 0,
      explanation: 'Products of many probabilities underflow to 0 in floating-point arithmetic; log-likelihood sums stay stable and preserve the argmax.',
    },
  ],
  24: [
    {
      type: 'application',
      prompt: 'A financial transaction dataset has missing values in a skewed numerical "Account Balance" column. Which imputation strategy is generally more robust to extreme outliers?',
      options: ['Median imputation (computed strictly on the training split)', 'Replacing missing values with 9999999', 'Dropping the entire dataset', 'Using the test set mean to fill training rows'],
      correct: 0,
      explanation: 'The median resists extreme skew/outliers, and fitting imputers only on training data prevents leakage.',
    },
    {
      type: 'mcq',
      prompt: 'Why must categorical variables without natural ordering (e.g., City Name) typically be one-hot encoded or embedded rather than assigned arbitrary integers 1, 2, 3?',
      options: ['Arbitrary integers introduce false ordinal magnitude relationships (implying City 3 > City 1)', 'Neural networks cannot read strings after one-hot encoding', 'One-hot encoding reduces dimensionality to 1', 'Integers cannot be stored in NumPy arrays'],
      correct: 0,
      explanation: 'Nominal categories lack numeric order; one-hot encoding or learned embeddings avoid misleading distance assumptions.',
    },
    {
      type: 'conceptual',
      prompt: 'What is the main risk of removing duplicate records AFTER splitting into train and test sets instead of BEFORE?',
      options: ['Identical samples can appear in both train and test sets, inflating test metrics via data leakage', 'Model training will run slower', 'Feature scaling will divide by zero', 'Gradient descent will stop updating biases'],
      correct: 0,
      explanation: 'Deduplicating prior to splitting prevents memorized training rows from leaking into evaluation.',
    },
  ],
  25: [
    {
      type: 'mcq',
      prompt: 'Which are the three standard categories of Feature Selection methods?',
      options: ['Filter methods, Wrapper methods, and Embedded methods', 'Encoder, Decoder, and Discriminator methods', 'Forward, Backward, and Random methods', 'Batch, Mini-batch, and Online methods'],
      correct: 0,
      explanation: 'Filter (statistical scores), Wrapper (subset search with a model), and Embedded (e.g., L1 Lasso regularization) are the three core families.',
    },
    {
      type: 'conceptual',
      prompt: 'How does effective feature selection help deep learning and ML models?',
      options: ['Removes irrelevant or redundant attributes, reducing noise, overfitting risk, and training time', 'Always increases the number of parameters exponentially', 'Eliminates the need for validation sets', 'Converts unsupervised tasks into supervised ones'],
      correct: 0,
      explanation: 'Pruning noisy or multicollinear features improves generalization and computational efficiency.',
    },
    {
      type: 'application',
      prompt: 'L1 (Lasso) regularization naturally drives weights of uninformative features to exact zero during model training. Which feature selection category is this?',
      options: ['Embedded method', 'Filter method', 'Manual wrapper grid search', 'Post-hoc data augmentation'],
      correct: 0,
      explanation: 'Embedded methods perform feature selection natively as part of the model optimization objective.',
    },
  ],
  26: [
    {
      type: 'numerical',
      prompt: 'Using Min-Max Normalization to [0, 1] on a feature with min = 20 and max = 100, what is the normalized value of x = 60?',
      options: ['0.5', '0.6', '0.25', '0.8'],
      correct: 0,
      explanation: '(x - min) / (max - min) = (60 - 20) / (100 - 20) = 40 / 80 = 0.5.',
    },
    {
      type: 'numerical',
      prompt: 'Using Z-Score Standardization z = (x − μ) / σ with mean μ = 50 and standard deviation σ = 10, what is the standardized value of x = 70?',
      options: ['2.0', '0.7', '-2.0', '1.4'],
      correct: 0,
      explanation: 'z = (70 - 50) / 10 = 2.0.',
    },
    {
      type: 'application',
      prompt: 'When applying Z-score standardization to a train/test split, how must μ and σ be computed to avoid data leakage?',
      options: ['Compute μ and σ on the training set only, then apply those same training statistics to transform both train and test sets', 'Compute μ and σ across the combined train + test dataset first', 'Compute separate independent means on each single test sample', 'Normalize only the training set and leave the test set unscaled'],
      correct: 0,
      explanation: 'Fitting scalers strictly on training data avoids leaking test distribution information while keeping scales consistent.',
    },
  ],
  27: [
    {
      type: 'application',
      prompt: 'A fraud detection dataset has 99.5% legitimate transactions and 0.5% fraud. Why is plain Accuracy misleading here?',
      options: ['A trivial model predicting "legitimate" for every row gets 99.5% accuracy while catching 0% of fraud; Precision, Recall, F1, and PR/ROC-AUC are needed', 'Accuracy cannot be calculated on binary labels', 'Precision is always equal to accuracy on imbalanced sets', 'Recall ignores false negatives'],
      correct: 0,
      explanation: 'Class imbalance masks failure on the minority class when measured solely by overall accuracy.',
    },
    {
      type: 'numerical',
      prompt: 'If a classifier achieves TP = 40, FP = 10, and FN = 10, what are its Precision and Recall?',
      options: ['Precision = 0.80, Recall = 0.80', 'Precision = 0.50, Recall = 0.80', 'Precision = 0.80, Recall = 0.40', 'Precision = 0.90, Recall = 0.90'],
      correct: 0,
      explanation: 'Precision = TP/(TP+FP) = 40/50 = 0.80; Recall = TP/(TP+FN) = 40/50 = 0.80.',
    },
    {
      type: 'conceptual',
      prompt: 'What is the primary benefit of k-fold Cross-Validation over a single random train/validation split?',
      options: ['Every sample serves in validation once, yielding a lower-variance, more reliable generalization estimate', 'It eliminates the need for preprocessing', 'It trains k times faster than a single split', 'It guarantees 0% test error'],
      correct: 0,
      explanation: 'Averaging performance across k folds reduces sensitivity to one lucky or unlucky split.',
    },
  ],
  28: [
    {
      type: 'mcq',
      prompt: 'How does the Adam optimizer improve upon basic Stochastic Gradient Descent (SGD)?',
      options: ['It combines adaptive per-parameter learning rates (second moment) with momentum (first moment)', 'It eliminates gradient computation completely', 'It only updates weights once per dataset', 'It replaces loss functions with random search'],
      correct: 0,
      explanation: 'Adam tracks exponentially decaying averages of both past gradients and squared gradients.',
    },
    {
      type: 'conceptual',
      prompt: 'How does Dropout regularize a neural network during training?',
      options: ['By randomly zeroing a fraction of neuron activations each step, preventing co-adaptation and acting like implicit ensembling', 'By permanently deleting training rows from disk', 'By dropping the validation split', 'By removing bias terms from the output layer'],
      correct: 0,
      explanation: 'Randomly deactivating neurons forces redundant distributed representations and reduces overfitting.',
    },
    {
      type: 'application',
      prompt: 'What is the purpose of Early Stopping during deep model training?',
      options: ['Halting training once validation loss stops improving for a patience window to prevent overfitting', 'Stopping training after epoch 1 regardless of loss', 'Stopping gradient flow in early input layers', 'Truncating dataset files to speed up disk reads'],
      correct: 0,
      explanation: 'Early stopping preserves the checkpoint with strongest validation generalization.',
    },
  ],
  29: [
    {
      type: 'conceptual',
      prompt: 'Why are GANs classified as implicit generative models rather than explicit density models?',
      options: ['They learn to sample directly from the target distribution without defining an explicit tractable probability density function p_θ(x)', 'They hide their code from developers', 'They require no training dataset', 'They only output binary class IDs'],
      correct: 0,
      explanation: 'GANs transform latent noise directly into samples via G(z) without evaluating a closed-form likelihood p(x).',
    },
    {
      type: 'mcq',
      prompt: 'Who introduced Generative Adversarial Networks in the seminal 2014 paper?',
      options: ['Ian Goodfellow and co-authors', 'Alan Turing', 'Claude Shannon', 'Edsger Dijkstra'],
      correct: 0,
      explanation: 'Ian Goodfellow et al. (2014) introduced GANs in "Generative Adversarial Nets".',
    },
    {
      type: 'application',
      prompt: 'Why can adversarial loss often produce sharper synthetic images than pixel-wise Mean Squared Error (MSE) loss?',
      options: ['MSE averages plausible pixel modes causing blur, whereas a learned Discriminator penalizes unrealistic blurry textures', 'MSE cannot be differentiated on images', 'Adversarial loss uses 1-bit monochrome images only', 'Discriminators copy pixels directly from the test set'],
      correct: 0,
      explanation: 'Pixel-wise averaging blurs multimodal predictions; adversarial critics enforce perceptual realism.',
    },
  ],
  30: [
    {
      type: 'mcq',
      prompt: 'In the standard GAN minimax objective min_G max_D V(D, G) = E[log D(x)] + E[log(1 − D(G(z)))], what is the Discriminator D trying to maximize?',
      options: ['Assigning probability near 1 to real data x and near 0 to fake samples G(z)', 'Assigning probability 0.5 to every sample immediately', 'Assigning probability 1 to fake samples G(z)', 'Minimizing the dimension of noise vector z'],
      correct: 0,
      explanation: 'Maximizing log D(x) + log(1 − D(G(z))) trains D to separate real images (1) from generated images (0).',
    },
    {
      type: 'conceptual',
      prompt: 'At the theoretical Nash equilibrium of an ideal GAN where p_g = p_data, what probability does the optimal Discriminator output for any sample?',
      options: ['0.5 (unable to distinguish real from generated)', '1.0 for every sample', '0.0 for every sample', 'Alternating between -1 and +1'],
      correct: 0,
      explanation: 'When generated and real distributions match perfectly, D*(x) = p_data / (p_data + p_g) = 0.5 everywhere.',
    },
    {
      type: 'application',
      prompt: 'Why are Generator and Discriminator weights updated in alternating steps rather than freezing one permanently?',
      options: ['Each network’s gradient depends on the current state of its opponent, co-evolving both players iteratively', 'PyTorch only supports one optimizer per computer', 'Freezing G speeds up fake image realism', 'Alternating eliminates the need for mini-batches'],
      correct: 0,
      explanation: 'Alternating updates keep D informative enough to guide G without immediately collapsing gradients.',
    },
  ],
  31: [
    {
      type: 'mcq',
      prompt: 'Which neural layer operation is commonly used inside a convolutional Generator to upsample a low-dimensional latent vector into a full image?',
      options: ['Transposed convolution (or nearest-neighbor upsampling + convolution)', 'Global average pooling', 'Argmax quantization', '1D text tokenization'],
      correct: 0,
      explanation: 'Transposed convolutions or upsample-plus-conv blocks progressively expand spatial resolution.',
    },
    {
      type: 'conceptual',
      prompt: 'In practice, why is the non-saturating Generator loss max_G E[log D(G(z))] preferred over min_G E[log(1 − D(G(z)))] early in training?',
      options: ['When D easily rejects early fake samples (D(G(z)) ≈ 0), log(1 − D(G(z))) saturates with tiny gradients, whereas log D(G(z)) provides strong gradients', 'It removes the Discriminator completely', 'It guarantees zero training epochs', 'It avoids using logarithms'],
      correct: 0,
      explanation: 'Early in training, non-saturating loss supplies much stronger gradient signal to help G improve.',
    },
    {
      type: 'application',
      prompt: 'What happens if the Discriminator is dramatically stronger than the Generator from the very start?',
      options: ['The Discriminator saturates near perfect accuracy and provides near-zero vanishing gradients to the Generator', 'The Generator immediately converges to photorealistic images', 'Training loss becomes convex', 'Mode diversity increases automatically'],
      correct: 0,
      explanation: 'Balancing capacity and update cadence prevents D from starving G of useful gradients.',
    },
  ],
  32: [
    {
      type: 'mcq',
      prompt: 'Which architectural guideline is a hallmark of Deep Convolutional GANs (DCGAN)?',
      options: ['Replacing spatial pooling layers with strided convolutions in D and fractional-strided (transposed) convolutions in G', 'Using only fully connected layers without convolutions', 'Removing Batch Normalization from every layer', 'Using sigmoid activation in all hidden layers'],
      correct: 0,
      explanation: 'DCGAN stabilized convolutional GANs using all-convolutional strided/transposed layers, BatchNorm, ReLU/Tanh in G, and LeakyReLU in D.',
    },
    {
      type: 'conceptual',
      prompt: 'Why does DCGAN use LeakyReLU rather than standard ReLU in the Discriminator?',
      options: ['LeakyReLU preserves a small non-zero slope for negative pre-activations, preventing dead neurons and sparse gradients', 'LeakyReLU outputs values strictly in [0, 1]', 'Standard ReLU cannot run on convolutional feature maps', 'LeakyReLU removes the need for a loss function'],
      correct: 0,
      explanation: 'Non-zero negative slopes keep gradient flow alive throughout the Discriminator.',
    },
    {
      type: 'application',
      prompt: 'Why is Batch Normalization omitted from the Generator output layer and Discriminator input layer in DCGAN?',
      options: ['Applying BatchNorm to those boundary layers caused sample oscillation and model instability', 'BatchNorm cannot normalize RGB tensors', 'It reduces image width by half', 'PyTorch disallows BatchNorm on layer 1'],
      correct: 0,
      explanation: 'Radford et al. empirically observed that skipping BatchNorm on G-output and D-input stabilized DCGAN convergence.',
    },
  ],
  33: [
    {
      type: 'mcq',
      prompt: 'Which probability distance metric does Wasserstein GAN (WGAN) optimize instead of Jensen–Shannon divergence?',
      options: ['Earth-Mover (Wasserstein-1) distance', 'Hamming distance', 'Manhattan pixel count', 'Jaccard set index'],
      correct: 0,
      explanation: 'Wasserstein-1 distance stays continuous and provides meaningful gradients even when real and fake supports do not overlap.',
    },
    {
      type: 'conceptual',
      prompt: 'In WGAN, why is the Discriminator renamed the "Critic" and stripped of its final sigmoid activation?',
      options: ['It outputs an unbounded real-valued Wasserstein score rather than a [0, 1] classification probability', 'It no longer trains on real images', 'It outputs discrete class integers', 'It uses a rule-based threshold instead of weights'],
      correct: 0,
      explanation: 'The critic approximates a 1-Lipschitz function whose real-valued score gap estimates Earth-Mover distance.',
    },
    {
      type: 'application',
      prompt: 'What constraint must the WGAN Critic satisfy, originally enforced via weight clipping (and later improved by gradient penalty in WGAN-GP)?',
      options: ['1-Lipschitz continuity', 'Strict orthogonality of all biases', 'Binary weight quantization', 'Zero mean image brightness'],
      correct: 0,
      explanation: 'Kantorovich–Rubinstein duality requires the critic to be 1-Lipschitz.',
    },
  ],
  34: [
    {
      type: 'mcq',
      prompt: 'How does StyleGAN achieve fine-grained, disentangled control over visual attributes (pose, lighting, hair texture)?',
      options: ['A mapping network transforms z into an intermediate latent space W injected across layers via Adaptive Instance Normalization (AdaIN)', 'It trains a separate GAN for every single pixel', 'It removes convolutional layers completely', 'It requires paired before/after images for every face'],
      correct: 0,
      explanation: 'Mapping z → W disentangles factors of variation and modulates multi-scale synthesis layers.',
    },
    {
      type: 'conceptual',
      prompt: 'What makes CycleGAN uniquely suited for UNPAIRED image-to-image translation (e.g., horses ↔ zebras)?',
      options: ['Cycle-consistency loss enforces that translating A → B → A reconstructs the original image without paired training examples', 'It requires pixel-aligned paired photos of every horse painted as a zebra', 'It uses only text prompts without images', 'It eliminates Discriminators'],
      correct: 0,
      explanation: 'Cycle-consistency loss prevents the generator from ignoring input content while matching target style.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'A studio wants to translate daytime street photos into nighttime photos using two separate unaligned photo folders. Which architecture fits directly?',
      options: ['CycleGAN', 'Standard supervised pixel-to-pixel MSE regression', 'Vanilla LSTM', '1D Naive Bayes'],
      correct: 0,
      explanation: 'CycleGAN translates between two unpaired visual domains using two generators, two discriminators, and cycle-consistency loss.',
    },
  ],
  35: [
    {
      type: 'conceptual',
      prompt: 'What is "Mode Collapse" in GAN training?',
      options: ['The Generator produces only a small handful of repetitive outputs instead of covering the full diversity of the real data distribution', 'The Discriminator predicts 0.5 on every image', 'The dataset runs out of disk storage', 'All pixel values become pure white'],
      correct: 0,
      explanation: 'In mode collapse, G exploits a narrow region that fools D and ignores other real data modes.',
    },
    {
      type: 'application',
      prompt: 'While training a GAN on MNIST digits 0–9, a student sees crisp images of the digit "7" for every latent noise vector z, and no other digits. What failure mode is this?',
      options: ['Mode collapse', 'Underfitting due to 0 epochs', 'Data leakage from test labels', 'Exploding positional encodings'],
      correct: 0,
      explanation: 'Generating high-quality copies of only one class regardless of z is textbook mode collapse.',
    },
    {
      type: 'conceptual',
      prompt: 'Why does vanishing gradient occur in standard GAN training when the Discriminator becomes overconfident?',
      options: ['When D(G(z)) approaches 0 sharply, the saturating minimax gradient with respect to G approaches zero, stalling learning', 'Because batch sizes become negative', 'Because ReLU has infinite slope', 'Because images are normalized to [-1, 1]'],
      correct: 0,
      explanation: 'Disjoint real and generated distributions allow an optimal D to separate them perfectly with flat zero gradients.',
    },
  ],
  36: [
    {
      type: 'mcq',
      prompt: 'Which quantitative metric evaluates both visual fidelity and diversity of GAN-generated images by comparing Inception feature distributions?',
      options: ['Fréchet Inception Distance (FID)', 'Mean Absolute Error (MAE) of filenames', 'BLEU-1 token overlap', 'R-squared regression score'],
      correct: 0,
      explanation: 'Lower FID indicates closer statistical alignment between real and generated deep image feature distributions.',
    },
    {
      type: 'application',
      prompt: 'How does one-sided label smoothing (e.g., setting real target labels to 0.9 instead of 1.0) help stabilize GAN training?',
      options: ['It prevents the Discriminator from becoming overly confident and producing extreme, saturating logits', 'It turns unsupervised learning into regression', 'It removes the need for a Generator', 'It doubles image resolution'],
      correct: 0,
      explanation: 'Soft real labels curb Discriminator overconfidence and smooth gradients supplied to the Generator.',
    },
    {
      type: 'conceptual',
      prompt: 'Which technique enforces the Lipschitz constraint in WGAN-GP without the capacity bottlenecks of hard weight clipping?',
      options: ['Adding a Gradient Penalty term that penalizes critic gradient norms deviating from 1 along interpolated points', 'Multiplying all weights by 100', 'Dropping the critic loss entirely', 'Using a single neuron critic'],
      correct: 0,
      explanation: 'WGAN-GP penalizes (‖∇D(x̂)‖₂ − 1)² directly, dramatically improving stability.',
    },
  ],
  37: [
    {
      type: 'application',
      prompt: 'When implementing a GAN training loop in PyTorch or TensorFlow, why must Generator gradients be detached (e.g., fake.detach()) during the Discriminator update step?',
      options: ['To avoid backpropagating Discriminator loss through Generator parameters and wasting compute/corrupting G gradients', 'To delete generated images from memory before viewing', 'Because PyTorch forbids two neural networks in one script', 'To make fake images identical to real images'],
      correct: 0,
      explanation: 'Detaching fake samples isolates the Discriminator update so only D weights are modified during D’s step.',
    },
    {
      type: 'mcq',
      prompt: 'When a GAN Generator ends with a Tanh activation (outputting [-1, 1]), how should training images be normalized before feeding them to the Discriminator?',
      options: ['Scaled to [-1, 1] so real and generated pixel ranges match', 'Kept in raw [0, 255] integers', 'Scaled to [100, 200]', 'Converted to binary ASCII text'],
      correct: 0,
      explanation: 'Matching input range [-1, 1] prevents D from trivially distinguishing real from fake via scale mismatch.',
    },
    {
      type: 'conceptual',
      prompt: 'Why is saving fixed-noise grid snapshots every few epochs a best practice during GAN implementation?',
      options: ['Evaluating G on the same fixed latent vectors z lets you visually track convergence and detect mode collapse over time', 'Because scalar GAN loss alone always decreases monotonically with quality', 'Fixed noise replaces random noise during training', 'Snapshots reduce GPU memory usage to zero'],
      correct: 0,
      explanation: 'Tracking a fixed z batch reveals qualitative progression and diversity issues immediately.',
    },
  ],
  38: [
    {
      type: 'conceptual',
      prompt: 'What distinguishes modern foundation-model-based Generative AI applications from earlier single-task ML models?',
      options: ['A single broadly pre-trained model can be adapted via prompting, grounding, or light fine-tuning across many multimodal downstream tasks', 'Foundation models require zero training compute', 'Single-task models never use neural networks', 'Foundation models cannot process text'],
      correct: 0,
      explanation: 'Foundation models generalize across diverse generation, summarization, and reasoning workflows.',
    },
    {
      type: 'mcq',
      prompt: 'Which combination reflects key application domains covered in CSE407 Unit V?',
      options: ['Content generation, art & creativity, image/video, text & music, healthcare, and finance', 'Only compiler optimization and CPU microcode', 'Only relational database normalization', 'Only physical circuit board soldering'],
      correct: 0,
      explanation: 'Unit V spans creative media, enterprise content enhancement, healthcare, finance, and deployment governance.',
    },
    {
      type: 'application',
      prompt: 'Why do production enterprise generative AI workflows often pair LLMs with Retrieval-Augmented Generation (RAG)?',
      options: ['Grounding generation in verified up-to-date domain documents reduces hallucinations without full model retraining', 'RAG eliminates the need for any prompt', 'RAG guarantees 0ms latency', 'RAG converts text models into GANs'],
      correct: 0,
      explanation: 'Retrieving authoritative context anchors responses in factual organizational data.',
    },
  ],
  39: [
    {
      type: 'mcq',
      prompt: 'Which task is an example of generative content ENHANCEMENT rather than purely from-scratch synthesis?',
      options: ['Image super-resolution, denoising, or selective inpainting of damaged photographs', 'Generating a random noise tensor without an input', 'Counting words in a file', 'Sorting rows alphabetically'],
      correct: 0,
      explanation: 'Enhancement takes existing degraded or partial media and improves fidelity, resolution, or completeness.',
    },
    {
      type: 'application',
      prompt: 'Why is a human-in-the-loop review step recommended for enterprise automated content drafting workflows?',
      options: ['To verify factual accuracy, brand alignment, and policy compliance before publication', 'Because generative models cannot produce grammatical sentences', 'To increase server electricity usage', 'To disable version control'],
      correct: 0,
      explanation: 'Human oversight catches subtle hallucinations, tone mismatches, or compliance risks.',
    },
    {
      type: 'conceptual',
      prompt: 'What is image inpainting in generative AI?',
      options: ['Reconstructing missing or masked regions of an image coherently based on surrounding context', 'Compressing a PNG into a ZIP file', 'Rotating an image by 90 degrees', 'Extracting EXIF camera metadata'],
      correct: 0,
      explanation: 'Inpainting fills masked regions seamlessly while maintaining global visual consistency.',
    },
  ],
  40: [
    {
      type: 'conceptual',
      prompt: 'What is a major ethical and legal debate surrounding AI-generated art and creative media?',
      options: ['Authorship, copyright ownership, and consent regarding copyrighted artistic works included in training datasets', 'Whether images can be displayed on LCD monitors', 'Whether RGB has three color channels', 'Whether digital art uses pixels'],
      correct: 0,
      explanation: 'Training-data provenance, artist attribution, and copyright frameworks remain central issues in creative AI.',
    },
    {
      type: 'application',
      prompt: 'How do designers commonly integrate Generative AI into co-creative workflows?',
      options: ['Rapidly exploring mood boards, concept iterations, and style variations before human artistic refinement', 'Replacing all design requirements gathering', 'Removing color palettes from digital tools', 'Avoiding client feedback'],
      correct: 0,
      explanation: 'Co-creative workflows accelerate early ideation while preserving human artistic intent and curation.',
    },
    {
      type: 'mcq',
      prompt: 'In Neural Style Transfer, what two primary visual qualities are combined from a content image and a style image?',
      options: ['High-level spatial structure/content from one image and texture/color statistics (style) from another', 'File size from one image and resolution from another', 'Only EXIF timestamps', 'Audio frequency and frame rate'],
      correct: 0,
      explanation: 'Neural style transfer optimizes content loss and style (Gram matrix) loss simultaneously.',
    },
  ],
  41: [
    {
      type: 'conceptual',
      prompt: 'What major additional challenge makes AI video generation significantly harder than single-frame image generation?',
      options: ['Maintaining temporal coherence, motion physics, and object identity consistency across consecutive frames', 'Video has no color channels', 'Images cannot be stored as tensors', 'Video generation requires no neural networks'],
      correct: 0,
      explanation: 'Frame-by-frame synthesis flickers unless models enforce spatiotemporal consistency.',
    },
    {
      type: 'mcq',
      prompt: 'How do modern text-to-image systems condition visual generation on a user’s prompt?',
      options: ['By encoding the text prompt into embeddings injected via cross-attention into the generative model', 'By printing the prompt text as pixels in the top corner', 'By searching Google Images and returning an exact URL', 'By converting text length into image brightness'],
      correct: 0,
      explanation: 'Cross-attention aligns semantic prompt embeddings with spatial latent features during synthesis.',
    },
    {
      type: 'application',
      prompt: 'Which practical constraint is most critical when deploying high-resolution image or video generation at scale?',
      options: ['GPU inference latency, memory footprint, and safety filtering of generated outputs', 'Keyboard typing speed of the developer', 'HTML tag indentation', 'Browser bookmark count'],
      correct: 0,
      explanation: 'Iterative diffusion/video synthesis is compute-intensive and requires moderation guardrails.',
    },
  ],
  42: [
    {
      type: 'conceptual',
      prompt: 'How does increasing the sampling "temperature" parameter affect autoregressive LLM text generation?',
      options: ['Higher temperature flattens the next-token probability distribution, making outputs more diverse/creative but riskier; lower temperature makes outputs more deterministic', 'Higher temperature deletes the prompt', 'Temperature controls CPU fan speed', 'Lower temperature always produces random gibberish'],
      correct: 0,
      explanation: 'Scaling logits by 1/T adjusts distribution entropy before softmax sampling.',
    },
    {
      type: 'mcq',
      prompt: 'What is the difference between symbolic music generation and raw audio music generation?',
      options: ['Symbolic models generate structured musical notation (e.g., MIDI notes/chords), while audio models synthesize acoustic waveforms or spectrograms directly', 'Symbolic music has no rhythm', 'Audio generation only produces silence', 'There is no difference'],
      correct: 0,
      explanation: 'MIDI/symbolic representations model pitch/timing tokens, whereas waveform/codec models generate full acoustic timbre.',
    },
    {
      type: 'application',
      prompt: 'What is a key limitation of LLMs in text generation that must be managed carefully in factual applications?',
      options: ['Hallucination — generating fluent, confident-sounding text that is factually incorrect or fabricated', 'Inability to generate English punctuation', 'Inability to output more than 5 words', 'Refusal to process lowercase letters'],
      correct: 0,
      explanation: 'Autoregressive likelihood maximizes plausibility rather than verified ground-truth factuality.',
      origin: 'official_course_material',
    },
  ],
  43: [
    {
      type: 'application',
      prompt: 'A hospital deploys a Generative AI tool to draft patient discharge summaries. Which combination of safeguards is mandatory before clinical rollout?',
      options: ['Clinician review-in-the-loop, strict patient privacy/de-identification, factual verification, and audit logging', 'Allowing unreviewed AI outputs to modify prescriptions directly', 'Uploading raw patient identities to public web forums', 'Disabling clinician edits to save time'],
      correct: 0,
      explanation: 'High-stakes clinical workflows require privacy compliance, hallucination mitigation, and licensed clinician sign-off.',
    },
    {
      type: 'conceptual',
      prompt: 'How can synthetic medical imaging generated by GANs or diffusion models responsibly support healthcare ML research?',
      options: ['Augmenting rare-disease datasets and enabling privacy-preserving research once validated against clinical artifacts and memorization risks', 'Replacing all real diagnostic scans for patients immediately', 'Eliminating the need for radiologists', 'Bypassing ethical review boards'],
      correct: 0,
      explanation: 'Synthetic data can improve class balance if carefully audited for clinical realism and patient memorization.',
    },
    {
      type: 'mcq',
      prompt: 'Which risk is particularly severe if a clinical generative AI model hallucinates in patient educational materials?',
      options: ['Direct patient harm from inaccurate dosage, symptom, or treatment guidance', 'Slightly slower CSS animation', 'Longer file paths', 'Unused database indexes'],
      correct: 0,
      explanation: 'Medical misinformation directly impacts patient safety, requiring rigorous evaluation and oversight.',
    },
  ],
  44: [
    {
      type: 'application',
      prompt: 'Which is a practical, high-value application of Generative AI in banking and finance?',
      options: ['Generating synthetic fraud scenarios for stress-testing detectors and summarizing lengthy regulatory filings with citations', 'Allowing an unmonitored chatbot to wire funds without authentication', 'Replacing double-entry accounting ledgers with stochastic sampling', 'Sharing customer credit card numbers in public prompts'],
      correct: 0,
      explanation: 'Synthetic edge-case simulation and citation-grounded compliance summarization deliver value while maintaining auditability.',
    },
    {
      type: 'conceptual',
      prompt: 'Why are auditability and explainability strictly required when deploying AI in regulated financial services?',
      options: ['Regulators and risk officers must trace how decisions or summaries were produced to ensure fairness, compliance, and accountability', 'Financial regulators ban all software documentation', 'Explainability removes the need for cybersecurity', 'Audit logs speed up matrix multiplication'],
      correct: 0,
      explanation: 'Regulated financial decisions must be inspectable, reproducible, and free from unlawful discriminatory bias.',
    },
    {
      type: 'mcq',
      prompt: 'What data security risk arises if employees paste confidential client financial records into an unapproved public LLM?',
      options: ['Sensitive data leakage and regulatory compliance violation', 'Improved encryption strength', 'Faster database indexing', 'Automatic bias removal'],
      correct: 0,
      explanation: 'Enterprise deployments require private/governed endpoints, data loss prevention, and zero-retention agreements.',
    },
  ],
  45: [
    {
      type: 'conceptual',
      prompt: 'Which four deployment challenges are central to Responsible Generative AI systems in production?',
      options: ['Bias & fairness, hallucination/reliability, privacy & security (including deepfakes), and inference cost/monitoring', 'Font choice, page margins, browser zoom, and dark mode only', 'Keyboard layout, mouse DPI, monitor size, and cable length', 'Only increasing model parameter count'],
      correct: 0,
      explanation: 'Responsible deployment balances technical reliability, ethical fairness, privacy/security, and operational governance.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'How can an engineering team systematically mitigate bias and unfairness before deploying a generative AI product?',
      options: ['Audit datasets for representation gaps, run red-teaming/fairness evaluations across subgroups, add guardrails, and monitor live outputs continuously', 'Hide evaluation results from stakeholders', 'Train exclusively on uncurated web dumps without filtering', 'Assume large parameter counts automatically eliminate bias'],
      correct: 0,
      explanation: 'Fairness requires deliberate data auditing, subgroup metrics, adversarial testing, and ongoing post-deployment monitoring.',
      origin: 'official_course_material',
    },
    {
      type: 'mcq',
      prompt: 'Why is provenance watermarking or cryptographic content credentials increasingly used for synthetic images and audio?',
      options: ['To help platforms and users distinguish AI-generated media from authentic recordings and combat deceptive deepfakes', 'To reduce file resolution to 16×16', 'To prevent models from learning weights', 'To replace HTTPS encryption'],
      correct: 0,
      explanation: 'Content provenance tools improve transparency and help mitigate misinformation risks.',
    },
  ],
};

/**
 * 5 Unit-End Test Question Banks (Units I–V), strictly scoped to each unit's syllabus.
 */
const UNIT_TEST_SPECS: Record<number, QSpec[]> = {
  1: [
    {
      type: 'conceptual',
      prompt: 'Trace the key paradigm shift from classical Symbolic AI → Machine Learning → Deep Learning.',
      options: ['Hand-crafted logic rules → Manual feature engineering with statistical models → End-to-end hierarchical representation learning', 'Deep Learning → Symbolic AI → Machine Learning', 'Manual feature engineering → Symbolic rules → Elimination of data', 'All three paradigms use identical rule engines'],
      correct: 0,
      explanation: 'Unit I tracks the progression from explicit symbolic rules to statistical ML and deep multi-layer representation learning.',
    },
    {
      type: 'application',
      prompt: 'Why is Transfer Learning especially impactful in Neural NLP and Computer Vision?',
      options: ['Pre-trained representations capture transferable linguistic/visual structure, dramatically reducing target task data and compute needs', 'It deletes hidden layers to make models linear', 'It prevents models from using GPUs', 'It eliminates validation testing'],
      correct: 0,
      explanation: 'Adapting pre-trained models accelerates convergence and improves accuracy on specialized downstream datasets.',
    },
    {
      type: 'numerical',
      prompt: 'An ANN has 5 inputs, 1 hidden layer of 4 neurons, and 2 output neurons (all dense with biases). How many total learnable parameters exist?',
      options: ['34 parameters [(5×4 + 4) + (4×2 + 2)]', '28 parameters [(5×4) + (4×2)]', '11 parameters [5 + 4 + 2]', '40 parameters'],
      correct: 0,
      explanation: 'Layer 1: 5×4 + 4 = 24; Layer 2: 4×2 + 2 = 10; Total = 34 parameters.',
    },
    {
      type: 'mcq',
      prompt: 'Which set contains ONLY hyperparameters (not learned weights)?',
      options: ['Learning rate, mini-batch size, number of hidden layers, epoch count', 'Weights W1, biases b1, learning rate, epoch count', 'Gradients ∂L/∂W, biases b2, weights W2', 'Hidden activations, loss value, output logits'],
      correct: 0,
      explanation: 'Hyperparameters govern model structure and training dynamics and are set externally.',
    },
    {
      type: 'conceptual',
      prompt: 'What mathematical mechanism allows backpropagation to assign error responsibility to weights in early hidden layers?',
      options: ['Recursive application of the multivariate chain rule from output loss back through layer Jacobians', 'Random guessing of weight signs', 'Forward-only matrix inversion', 'Sorting weights in ascending order'],
      correct: 0,
      explanation: 'Backpropagation propagates local error signals layer-by-layer using the chain rule.',
    },
  ],
  2: [
    {
      type: 'conceptual',
      prompt: 'Define generative modeling and identify how it differs from discriminative modeling.',
      options: ['Generative models model P(X) or P(X,Y) to synthesize new instances, while discriminative models model P(Y|X) to separate classes', 'Generative models only classify images while discriminative models create new art', 'Both learn identical conditional boundaries without sampling', 'Discriminative models always require latent Gaussian priors'],
      correct: 0,
      explanation: 'Directly aligned with CSE407 Unit II & RVCE benchmark Part B Q2A.',
      origin: 'official_course_material',
    },
    {
      type: 'conceptual',
      prompt: 'In a Variational Autoencoder (VAE), what is the exact role of KL divergence alongside reconstruction loss?',
      options: ['Regularizes the encoded latent distribution toward a standard normal prior N(0, I) so the latent space stays continuous and sampleable', 'Forces the encoder to memorize training labels verbatim', 'Replaces the decoder network during inference', 'Maximizes pixel-wise reconstruction error'],
      correct: 0,
      explanation: 'Directly aligned with Unit II VAEs & RVCE benchmark Part B Q4A.',
      origin: 'official_course_material',
    },
    {
      type: 'numerical',
      prompt: 'A Transformer layer has model dimension d_model = 512 split across h = 8 parallel attention heads. What is the per-head key dimension d_k and its scaling factor √d_k?',
      options: ['d_k = 64 and √d_k = 8', 'd_k = 512 and √d_k = 22.6', 'd_k = 8 and √d_k = 2.83', 'd_k = 128 and √d_k = 11.3'],
      correct: 0,
      explanation: 'd_k = d_model / h = 512 / 8 = 64, so √d_k = 8.',
    },
    {
      type: 'mcq',
      prompt: 'How do LSTMs preserve long-range sequence information better than vanilla RNNs?',
      options: ['Through a gated cell-state pathway controlled by forget, input, and output gates', 'By removing sequential order entirely', 'By using 2D image convolutions', 'By training without backpropagation through time'],
      correct: 0,
      explanation: 'Gated additive cell-state updates counteract vanishing gradients over long sequences.',
    },
    {
      type: 'application',
      prompt: 'Which pairing matches Architecture → Core Strength accurately?',
      options: ['Transformers: parallel long-range sequence modeling · VAEs: smooth probabilistic latent space · GANs: sharp implicit sample generation · LSTMs: compact gated recurrence', 'Transformers: gated recurrence · VAEs: minimax discriminator · GANs: closed-form likelihood · LSTMs: parallel self-attention', 'All four have identical computational complexity and training objectives', 'VAEs and LSTMs cannot handle continuous data'],
      correct: 0,
      explanation: 'Synthesizes the comparative study from Lecture 20 across all Unit II models.',
    },
  ],
  3: [
    {
      type: 'numerical',
      prompt: 'A feature has training mean μ = 100 and σ = 25. After Z-score standardization, what value does x = 75 map to?',
      options: ['-1.0', '1.0', '0.75', '-0.25'],
      correct: 0,
      explanation: 'z = (75 - 100) / 25 = -1.0.',
    },
    {
      type: 'conceptual',
      prompt: 'Why is minimizing cross-entropy loss mathematically connected to Maximum Likelihood Estimation (MLE)?',
      options: ['Minimizing cross-entropy is equivalent to maximizing the log-likelihood of observed target labels under the predicted distribution', 'Cross-entropy ignores predicted probabilities', 'MLE only applies to linear regression', 'Cross-entropy maximizes variance'],
      correct: 0,
      explanation: 'Negative log-likelihood of a Bernoulli/Categorical model yields binary/categorical cross-entropy.',
    },
    {
      type: 'application',
      prompt: 'When preprocessing customer financial data with missing entries, differing scales, and irrelevant IDs, which order of operations prevents data leakage?',
      options: ['Drop irrelevant IDs → Split train/val/test → Fit imputer & scaler on training split only → Transform all splits', 'Fit scaler on full dataset → Impute using test median → Split train/test', 'Train model on raw strings → Scale test set only', 'Duplicate minority rows into both train and test splits'],
      correct: 0,
      explanation: 'Fitting preprocessing transforms strictly after splitting prevents test information from leaking into training.',
    },
    {
      type: 'mcq',
      prompt: 'Which regularization technique randomly deactivates hidden activations during training to prevent neuron co-adaptation?',
      options: ['Dropout', 'Min-Max scaling', 'Stratified sampling', 'One-hot encoding'],
      correct: 0,
      explanation: 'Dropout regularizes deep networks by sampling thinned sub-networks every step.',
    },
    {
      type: 'application',
      prompt: 'On a heavily imbalanced medical screening dataset, a model achieves 98% accuracy but only 0.15 Recall on positive disease cases. What should the engineer conclude?',
      options: ['The model misses 85% of positive cases despite high accuracy; threshold tuning, class weighting, or resampling is needed', 'The model is production-ready because accuracy exceeds 95%', 'Recall is irrelevant for medical screening', 'Increasing learning rate to 10 will fix class imbalance'],
      correct: 0,
      explanation: 'High accuracy on imbalanced data can hide severe false-negative rates.',
    },
  ],
  4: [
    {
      type: 'conceptual',
      prompt: 'Explain how the Generator and Discriminator interact during standard GAN training.',
      options: ['G transforms random noise z into synthetic samples to fool D, while D classifies real vs. generated samples; alternating updates drive G toward the real distribution', 'G classifies real images while D generates random noise', 'Both networks optimize the exact same loss direction simultaneously', 'G copies real images directly from D’s weights'],
      correct: 0,
      explanation: 'Aligned with Unit IV & RVCE benchmark Part B Q5A.',
      origin: 'official_course_material',
    },
    {
      type: 'mcq',
      prompt: 'Which GAN variant introduced Earth-Mover (Wasserstein-1) distance and a 1-Lipschitz critic to address vanishing gradients?',
      options: ['WGAN', 'Vanilla Perceptron', 'Autoencoder', 'LSTM'],
      correct: 0,
      explanation: 'Wasserstein GAN replaces JS divergence with continuous Earth-Mover distance.',
    },
    {
      type: 'conceptual',
      prompt: 'What is the distinguishing objective that allows CycleGAN to perform unpaired image-to-image translation?',
      options: ['Cycle-consistency loss ensuring F(G(x)) ≈ x and G(F(y)) ≈ y alongside adversarial losses', 'Supervised L1 pixel loss on paired photographs', 'Word2Vec negative sampling', 'KL divergence on 1D text tokens'],
      correct: 0,
      explanation: 'Aligned with Unit IV & RVCE benchmark Part B Q5B.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'A GAN trained on faces outputs nearly identical faces regardless of latent input z. Which issue occurred and which remedies help?',
      options: ['Mode collapse — mitigated by WGAN-GP, minibatch discrimination, feature matching, or unrolled GANs', 'Perfect Nash equilibrium — stop training immediately', 'Over-normalization — remove all activation functions', 'Underflow in tokenization — increase vocabulary size'],
      correct: 0,
      explanation: 'Mode collapse restricts sample diversity; improved objectives (WGAN-GP) and minibatch/spectral techniques stabilize coverage.',
    },
    {
      type: 'application',
      prompt: 'In PyTorch/TensorFlow GAN training, why do we evaluate FID and inspect fixed-z generated grids rather than relying solely on Generator loss?',
      options: ['Raw adversarial loss oscillates as the opponent changes and does not reliably correlate with image quality or diversity', 'FID is faster to compute than scalar addition', 'Generator loss is always negative infinity', 'TensorFlow does not print loss numbers'],
      correct: 0,
      explanation: 'Adversarial losses reflect relative game state; FID and visual grids measure actual fidelity and diversity.',
    },
  ],
  5: [
    {
      type: 'application',
      prompt: 'A university plans a Generative AI virtual assistant for admissions, exams, and fee queries. What architecture pattern best minimizes inaccurate policy answers?',
      options: ['Retrieval-Augmented Generation (RAG) grounded in official university handbooks with source citations and fallback to human support', 'Pure ungrounded LLM generation at temperature 1.5', 'Training a DCGAN on campus photos', 'Disabling policy updates after launch'],
      correct: 0,
      explanation: 'Aligned with CSE407 Assignment 2 (Unit V) — grounding institutional assistants in authoritative records prevents hallucinated rules.',
    },
    {
      type: 'conceptual',
      prompt: 'Which combination best summarizes the key evaluation criteria for deploying a healthcare Generative AI documentation assistant?',
      options: ['Clinical accuracy/factuality, patient privacy & compliance, usability, bias/safety auditing, and human-in-the-loop accountability', 'Only word count and response speed', 'Only GPU brand and CSS styling', 'Removing physician oversight to maximize automation'],
      correct: 0,
      explanation: 'Directly aligned with CSE407 Assignment 2 Problem 6 (Unit V, CO5, Bloom’s V).',
    },
    {
      type: 'mcq',
      prompt: 'What are the main challenges of deploying Generative AI systems in regulated financial institutions?',
      options: ['Hallucination risk, confidential data leakage, auditability/explainability, and regulatory compliance', 'Lack of numerical datasets', 'Inability to summarize PDF documents', 'Absence of internet browsers'],
      correct: 0,
      explanation: 'Financial deployments require strict data governance, audit trails, and factual verification.',
    },
    {
      type: 'conceptual',
      prompt: 'How do fairness metrics such as statistical parity and equal opportunity support responsible AI deployment?',
      options: ['They quantitatively measure whether model outcomes or error rates disparately disadvantage protected demographic groups', 'They measure GPU memory bandwidth', 'They replace training loss functions in image super-resolution', 'They encrypt network traffic'],
      correct: 0,
      explanation: 'Aligned with Unit V Responsible AI & RVCE benchmark Part B Q9B/Q10B.',
      origin: 'official_course_material',
    },
    {
      type: 'application',
      prompt: 'Which deployment practice best mitigates deepfake misuse and synthetic misinformation in media applications?',
      options: ['Safety classifiers, provenance watermarking/metadata credentials, usage policies, and clear AI disclosure labels', 'Hiding whether content was AI-generated', 'Removing all input/output filters', 'Publishing model weights without safety documentation'],
      correct: 0,
      explanation: 'Layered provenance, guardrails, and transparent disclosure reduce synthetic media harms.',
    },
  ],
};

/**
 * 15 Separate Practical Lab Assessments for CSE407P (distinct practical/code/observation structure!)
 */
const LAB_ASSESSMENT_SPECS: Record<number, QSpec[]> = {
  1: [
    { type: 'observation', prompt: 'In Lab 1 environment setup, why do we verify `torch.cuda.is_available()` or `tf.config.list_physical_devices("GPU")` before training generative models?', options: ['To confirm hardware GPU acceleration is active so deep model training does not stall on CPU', 'To check internet download speed', 'To install Python 3.10 automatically', 'To delete local checkpoints'], correct: 0, explanation: 'Deep generative models rely heavily on GPU matrix acceleration in Colab or lab workstations.' },
    { type: 'code', prompt: 'Which Python statement cleanly inspects installed library versions for reproducibility in Lab 1?', options: ['print(torch.__version__, transformers.__version__)', 'import version.all()', 'pip run check-gpu', 'python --train-gan'], correct: 0, explanation: 'Recording exact framework versions ensures notebooks remain reproducible.' },
    { type: 'conceptual', prompt: 'When contrasting discriminative vs. generative demos in Lab 1, what observable output distinguishes the generative demo?', options: ['It synthesizes novel content (e.g., generated text or image) rather than returning only a class label', 'It prints only accuracy percentages', 'It requires zero Python imports', 'It runs without a model'], correct: 0, explanation: 'Generative models produce new samples from learned distributions.' },
  ],
  2: [
    { type: 'code', prompt: 'When training a basic MNIST Autoencoder in Lab 2, what target tensor is compared against the decoder’s output in the reconstruction loss?', options: ['The input image tensor x itself (unsupervised/self-supervised reconstruction)', 'The one-hot digit class label y (0–9)', 'A random Gaussian matrix', 'The learning rate scalar'], correct: 0, explanation: 'Autoencoders minimize reconstruction error between decoded output x̂ and input x.' },
    { type: 'observation', prompt: 'What happens to MNIST reconstructions if the Autoencoder bottleneck latent dimension is reduced from 32 down to 2?', options: ['Reconstructions become visibly blurrier with higher reconstruction loss due to stronger information compression', 'Reconstruction loss drops to exact zero', 'Input images become RGB automatically', 'Training stops using backpropagation'], correct: 0, explanation: 'A tighter bottleneck forces heavier lossy compression.' },
    { type: 'conceptual', prompt: 'Why are MNIST pixel values divided by 255.0 before feeding them into a Sigmoid-output Autoencoder?', options: ['Scaling pixels to [0, 1] matches the [0, 1] output range of Sigmoid and binary cross-entropy / MSE loss', 'Because 255 is the batch size', 'Sigmoid only accepts integer inputs', 'To convert 28×28 images into 14×14 images'], correct: 0, explanation: 'Matching input and output scales ensures valid loss computation.' },
  ],
  3: [
    { type: 'code', prompt: 'In a PyTorch/TensorFlow VAE implementation, why does the encoder output TWO vectors (mu and log_var) instead of one latent vector z?', options: ['They parameterize the mean and log-variance of the Gaussian posterior q(z|x) for reparameterized sampling', 'One is for training and one is for saving CSV logs', 'They store image width and height', 'One is the Generator and one is the Discriminator'], correct: 0, explanation: 'Predicting log_var ensures numerical stability and positive variance via exp(0.5 * log_var).' },
    { type: 'observation', prompt: 'When traversing a 2D VAE latent grid in Lab 3, what visual behavior confirms KL regularization worked properly?', options: ['Generated digits morph smoothly across adjacent grid coordinates with no dead blank gaps', 'Every grid cell outputs identical noise', 'Only a single digit appears across the entire grid', 'Loss values become NaN'], correct: 0, explanation: 'KL regularization packs latent codes smoothly around N(0, I), enabling continuous interpolation.' },
    { type: 'conceptual', prompt: 'What happens if the KL divergence term weight is set to 0 in a VAE training script?', options: ['The VAE degenerates into a standard deterministic autoencoder with an unregularized latent space', 'Generated images become 4K resolution', 'The reparameterization trick becomes invalid syntax', 'Reconstruction loss disappears'], correct: 0, explanation: 'Without KL regularization, the encoder ignores the prior distribution.' },
  ],
  4: [
    { type: 'code', prompt: 'In Lab 4 MNIST GAN code, why do we zero optimizer gradients (`opt_D.zero_grad()` and `opt_G.zero_grad()`) separately each step?', options: ['Because PyTorch accumulates gradients by default, and D and G have distinct loss functions and update steps', 'To reset model weights back to random values', 'To clear MNIST from RAM', 'Because Adam cannot store gradients'], correct: 0, explanation: 'Separating optimizer steps ensures D and G update only from their respective losses.' },
    { type: 'observation', prompt: 'In early epochs of Lab 4 GAN training, what visual progression do you expect from the saved sample grids?', options: ['Random static noise → faint stroke blobs → recognizable handwritten digit contours', 'Photorealistic digits at step 0 degrading into noise', 'Text sentences instead of digits', 'Exact bit-for-bit copies of MNIST index 0'], correct: 0, explanation: 'As G receives adversarial gradients from D, structure emerges progressively.' },
    { type: 'conceptual', prompt: 'When computing Generator loss in Lab 4, what target label is passed to BCEWithLogitsLoss for D(G(z))?', options: ['Ones (real label = 1), because G wants D to classify generated digits as real', 'Zeros (fake label = 0)', 'Digit classes 0–9', 'Negative infinity'], correct: 0, explanation: 'Training G against target=1 implements the non-saturating Generator objective.' },
  ],
  5: [
    { type: 'code', prompt: 'In a Conditional GAN (cGAN) implemented in Lab 5, how is the target class label y supplied to both Generator and Discriminator?', options: ['Embedded/one-hot encoded and concatenated with latent noise z (for G) and image features (for D)', 'Used only after training finishes', 'Added to the learning rate', 'Ignored during training'], correct: 0, explanation: 'Conditioning both G and D on class label y forces generated outputs to match requested labels.' },
    { type: 'observation', prompt: 'How do you verify in Lab 5 that a Conditional GAN actually learned label conditioning rather than ignoring y?', options: ['Fix noise z while varying class label y across 0–9 and observe that outputs switch cleanly to each requested class', 'Check that the script exits with code 0', 'Print the number of parameters', 'Disable BatchNorm'], correct: 0, explanation: 'Varying y with fixed z isolates class-conditional control.' },
    { type: 'conceptual', prompt: 'Why does DCGAN in Lab 5 replace dense layers with strided/transposed convolutions on custom image datasets?', options: ['Convolutional inductive bias captures spatial hierarchies far more efficiently than dense MLPs', 'Dense layers cannot run on GPUs', 'Convolutions eliminate the need for datasets', 'Strided convolutions remove all weights'], correct: 0, explanation: 'Spatial convolutions scale naturally to multi-channel images.' },
  ],
  6: [
    { type: 'code', prompt: 'Before feeding text into an LSTM text generator in Lab 6, what preprocessing pipeline is required?', options: ['Tokenize characters/words → map to integer IDs → build input–target shifted sequences → embed vectors', 'Convert text to 2D grayscale BMP images', 'Sort all words alphabetically across the entire corpus', 'Remove all vowels'], correct: 0, explanation: 'Next-token prediction shifts sequences by one step so each prefix predicts the following token.' },
    { type: 'observation', prompt: 'When sampling text from your trained Lab 6 LSTM at temperature = 0.2 vs. temperature = 1.4, what output difference is observed?', options: ['Low temperature (0.2) produces repetitive, conservative phrases; high temperature (1.4) yields more creative but noisier/less grammatical text', 'Both produce identical outputs', 'High temperature outputs empty strings', 'Low temperature randomizes every character'], correct: 0, explanation: 'Temperature directly scales softmax entropy during sequential decoding.' },
    { type: 'conceptual', prompt: 'Which loss function is standard when training an LSTM to predict the next token ID over vocabulary size V?', options: ['Cross-Entropy Loss over V logits', 'Mean Squared Error on raw ASCII strings', 'KL divergence against a 2D image', 'Hinge loss on binary pixels'], correct: 0, explanation: 'Next-token prediction is multi-class classification over the vocabulary.' },
  ],
  7: [
    { type: 'code', prompt: 'Using Hugging Face `transformers` in Lab 7, which high-level abstraction runs pretrained text generation in just a few lines?', options: ['pipeline("text-generation", model="gpt2")', 'sklearn.fit("gpt2")', 'numpy.generate_text()', 'cv2.imread("gpt2")'], correct: 0, explanation: 'Hugging Face `pipeline()` wraps tokenizer, pretrained model, and decoding cleanly.' },
    { type: 'conceptual', prompt: 'Comparing GPT, BERT, and T5 explored in Lab 7, which architectural category matches each model?', options: ['GPT: Decoder-only · BERT: Encoder-only · T5: Encoder–Decoder', 'GPT: Encoder-only · BERT: Decoder-only · T5: LSTM-only', 'All three are convolutional GANs', 'BERT is decoder-only and GPT is encoder-only'], correct: 0, explanation: 'Understanding encoder vs. decoder vs. encoder–decoder specialization guides model selection.' },
    { type: 'observation', prompt: 'In Lab 7, why does setting `do_sample=True` with `top_p=0.9` prevent the repetitive loops often seen with greedy decoding?', options: ['Nucleus sampling stochastically samples from the smallest top probability mass p instead of always picking the single argmax token', 'It truncates output to 1 word', 'It disables attention heads', 'It resets the tokenizer vocabulary'], correct: 0, explanation: 'Top-p (nucleus) sampling balances coherence and lexical diversity.' },
  ],
  8: [
    { type: 'conceptual', prompt: 'How does Stable Diffusion generate an image during inference in Lab 8?', options: ['It iteratively denoises random latent noise over T steps conditioned on the text prompt, then decodes the latent via a VAE decoder', 'It computes a single forward pass of a linear classifier', 'It retrieves an existing JPEG from a SQL table', 'It trains a new GAN from scratch per prompt'], correct: 0, explanation: 'Latent diffusion runs reverse denoising in compressed VAE latent space.' },
    { type: 'observation', prompt: 'When comparing `num_inference_steps=5` vs. `num_inference_steps=30` in Lab 8, what trade-off do you observe?', options: ['More steps improve visual detail and coherence at the cost of higher inference latency', 'Fewer steps always take longer', 'Inference steps have zero effect on output quality', '30 steps disables the text prompt'], correct: 0, explanation: 'Iterative denoising trades compute time for finer synthesis quality.' },
    { type: 'conceptual', prompt: 'In your Lab 8 comparison between Diffusion Models and GANs, what is a key practical difference?', options: ['Diffusion models offer stable training and rich prompt controllability but slower multi-step sampling, whereas GANs sample in one fast forward pass but are harder to train stably', 'GANs require 1,000 denoising steps while Diffusion runs in 1 step', 'Diffusion models cannot generate color images', 'GANs never suffer mode collapse'], correct: 0, explanation: 'Captures the core speed vs. stability/controllability trade-off.' },
  ],
  9: [
    { type: 'conceptual', prompt: 'In neural Text-to-Speech (TTS) pipelines such as Tacotron discussed in Lab 9, what are the two typical stages?', options: ['Acoustic model (text → mel-spectrogram) followed by a neural vocoder (mel-spectrogram → audio waveform)', 'Tokenizer → JPEG encoder', 'GAN → SQL table', 'CNN → CSV export'], correct: 0, explanation: 'Separating linguistic-to-spectrogram mapping from waveform synthesis produces natural speech.' },
    { type: 'observation', prompt: 'When inspecting generated speech or music outputs in Lab 9, what artifacts indicate model or sampling-rate issues?', options: ['Robotic prosody, clipping distortion, unnatural pauses, or pitch drift when playback sample rate mismatches model output rate', 'Text font size shrinking', 'HTML table misalignment', 'Missing Python docstrings'], correct: 0, explanation: 'Matching playback sample rate (e.g., 16kHz/22.05kHz/24kHz) and auditing audio artifacts is essential.' },
    { type: 'application', prompt: 'What ethical precaution applies directly to AI voice synthesis tools explored in Lab 9?', options: ['Never clone an individual’s voice without explicit consent, and disclose synthetic audio clearly', 'Clone any public speaker freely for commercial ads', 'Disable audio metadata', 'Skip consent for impersonation demos'], correct: 0, explanation: 'Voice cloning carries high impersonation and fraud risks requiring strict consent.' },
  ],
  10: [
    { type: 'application', prompt: 'When using AI code assistants (GitHub Copilot, Code Llama) in Lab 10 to write Python scripts, what engineering verification step is mandatory?', options: ['Review generated logic for security flaws/hallucinated APIs and run unit tests before accepting code', 'Commit generated code directly to production without reading it', 'Disable linting and type checking', 'Paste secret API keys into code comments'], correct: 0, explanation: 'AI-generated code can contain subtle bugs, outdated APIs, or insecure patterns.' },
    { type: 'observation', prompt: 'How does providing clear function signatures, type hints, and docstrings affect AI code generation quality in Lab 10?', options: ['Specific context and constraints sharply improve accuracy and reduce hallucinated parameter names', 'It causes syntax errors in Python', 'It prevents completion suggestions', 'It has no effect'], correct: 0, explanation: 'Structured code context acts as precise conditioning for code LLMs.' },
    { type: 'code', prompt: 'If an AI assistant suggests using `eval(user_input)` to parse JSON in a Python script, how should you correct it?', options: ['Replace `eval()` with safe `json.loads(user_input)` to prevent arbitrary code execution', 'Keep `eval()` because it is shorter', 'Wrap `eval()` in a print statement', 'Run the script as root'], correct: 0, explanation: 'Never evaluate untrusted input with `eval()`; use safe structured parsers.' },
  ],
  11: [
    { type: 'observation', prompt: 'When testing AI-generated text/image detectors in Lab 11, why must students evaluate BOTH false positives and false negatives?', options: ['Detectors are probabilistic and can falsely flag authentic human writing (false positive) or miss edited AI outputs (false negative)', 'Detectors are always 100% infallible', 'False positives only happen on images', 'Metrics do not apply to ethics labs'], correct: 0, explanation: 'Over-relying on imperfect AI detectors can unfairly penalize authentic human work.' },
    { type: 'application', prompt: 'During Lab 11 bias auditing, a prompt for "a software engineer" overwhelmingly generates one demographic group. What does this demonstrate?', options: ['Representation bias inherited from training corpora that must be measured and mitigated', 'A Python syntax error', 'GPU overheating', 'Normal random noise unrelated to data'], correct: 0, explanation: 'Auditing prompt outputs reveals systemic demographic skews.' },
    { type: 'conceptual', prompt: 'Why do deepfakes pose a severe trust challenge in modern media ecosystems?', options: ['Low-cost realistic synthetic audio/video can fabricate convincing events, fueling fraud and misinformation', 'Deepfakes reduce video file sizes too much', 'Deepfakes only work on black-and-white drawings', 'Deepfakes cannot be viewed in web browsers'], correct: 0, explanation: 'Synthetic media realism lowers the barrier to convincing impersonation and disinformation.' },
  ],
  12: [
    { type: 'application', prompt: 'At the start of Lab 12 mini-project development, what defines a well-scoped Generative AI student project?', options: ['Clear problem statement, chosen model/API architecture, defined evaluation criteria, ethical safeguards, and reproducible code', 'Copying a notebook without understanding inputs or metrics', 'Skipping error handling and documentation', 'Hardcoding secret API keys inside public GitHub commits'], correct: 0, explanation: 'Clear scoping and evaluation criteria make a mini-project demonstrable and defensible.' },
    { type: 'code', prompt: 'How should an OpenAI or Hugging Face API key be supplied in a Lab 12 Python mini-project?', options: ['Loaded from server-side environment variables (`os.environ.get(...)`) with `.env` excluded in `.gitignore`', 'Hardcoded directly at the top of `app.py` and pushed to GitHub', 'Printed inside the UI footer', 'Saved in a public CSV file'], correct: 0, explanation: 'Environment-based secret management prevents credential leaks.' },
    { type: 'observation', prompt: 'Why should students log latency, failure cases, and sample outputs during Lab 12 prototyping?', options: ['Evidence of edge-case testing strengthens evaluation, debugging, and viva defense', 'Logging prevents models from running', 'Only successful outputs matter in engineering', 'Latency cannot be measured in Python'], correct: 0, explanation: 'Systematic evaluation demonstrates real engineering rigor.' },
  ],
  13: [
    { type: 'code', prompt: 'When deploying a Generative AI demo with Streamlit or Flask in Lab 13, why should heavy model weights be cached/loaded once at startup (e.g., `@st.cache_resource`)?', options: ['Reloading gigabyte models on every HTTP request causes extreme latency and out-of-memory crashes', 'Caching deletes model weights after 1 request', 'Flask cannot run Python functions without decorators', 'Caching disables user inputs'], correct: 0, explanation: 'Loading models once per worker keeps interactive inference responsive and memory-safe.' },
    { type: 'application', prompt: 'Which input validation checks are essential before sending user form input to a deployed Flask/Streamlit GenAI endpoint?', options: ['Length limits, empty/type checks, basic rate limiting, and graceful error handling for API timeouts', 'Passing raw unbounded input directly without try/except', 'Returning raw server stack traces to end users', 'Allowing arbitrary shell commands'], correct: 0, explanation: 'Input validation protects availability, cost budgets, and security.' },
    { type: 'observation', prompt: 'In Lab 13 deployment testing, what confirms your web deployment works end-to-end?', options: ['A clean UI accepts valid input, invokes the model backend reliably, handles errors gracefully, and renders outputs within acceptable latency', 'Only that `pip install flask` succeeded', 'Static screenshots with no working backend', 'Running only on hardcoded mock strings'], correct: 0, explanation: 'End-to-end verification tests real user interaction through the deployed interface.' },
  ],
  14: [
    { type: 'application', prompt: 'During Lab 14 project presentation and peer review, which elements provide the strongest technical demonstration?', options: ['Live working demo, architecture diagram, quantitative & qualitative evaluation, failure-case analysis, and ethical/deployment reflection', 'Reading raw library installation logs aloud', 'Skipping limitations completely', 'Showing only slide titles'], correct: 0, explanation: 'Complete technical storytelling demonstrates depth across design, implementation, and evaluation.' },
    { type: 'conceptual', prompt: 'What makes peer review feedback constructive during Lab 14?', options: ['Specific, evidence-based observations covering functionality, usability, edge cases, and actionable improvements', 'Vague single-word comments with no justification', 'Evaluating teammates on unrelated personal traits', 'Ignoring whether the deployed model actually works'], correct: 0, explanation: 'Structured peer review improves engineering quality for both presenter and reviewer.' },
    { type: 'observation', prompt: 'If a live model API hits a rate limit during demonstration, what backup practice demonstrates good engineering preparation?', options: ['Graceful UI error handling plus logged reproducible test runs/artifacts showing verified performance', 'Crashing with an unhandled traceback', 'Fabricating outputs live', 'Exposing secret keys onscreen'], correct: 0, explanation: 'Resilient demos handle transient external dependencies transparently.' },
  ],
  15: [
    { type: 'application', prompt: 'In the concluding Lab 15 presentation & viva session, how should a student connect their CSE407P project back to CO5?', options: ['Demonstrate end-to-end implementation, responsible deployment safeguards, and evaluation of a real-world Generative AI application', 'Recite only historical AI dates from Week 1', 'Skip deployment and ethics discussion', 'Present unrelated coursework'], correct: 0, explanation: 'CO5 centers on implementing and evaluating real-world Generative AI applications responsibly.' },
    { type: 'conceptual', prompt: 'Why is final repository cleanup (README, reproducible `requirements.txt`, `.env.example`, zero committed secrets) part of Lab 15 submission?', options: ['Ensures evaluators and peers can safely reproduce the project without leaking private credentials', 'Makes repository folders larger', 'Replaces the need for working code', 'Prevents Git commits'], correct: 0, explanation: 'Reproducibility and secret hygiene are core software engineering standards.' },
    { type: 'observation', prompt: 'Which post-deployment monitoring metric is most useful to track after releasing a Generative AI web application?', options: ['Error rate, p95 response latency, token/compute cost per request, and user-flagged quality/safety issues', 'Developer desk temperature', 'Number of comments in CSS', 'Local browser window width only'], correct: 0, explanation: 'Operational and quality telemetry keep generative systems reliable over time.' },
  ],
};

/**
 * Generates the initial complete assessment catalog:
 * - 45 CSE407 Lecture Tests
 * - 5 CSE407 Unit-End Tests
 * - 15 CSE407P Lab Practical Assessments
 * - 1 CSE407P Lab Capstone Assessment
 *
 * All start with `approvalStatus: 'pending_faculty_approval'` and `isPublished: false`
 * so faculty explicitly reviews, edits if desired, approves, and publishes them.
 */
export function buildInitialAssessments(): AssessmentDefinition[] {
  const now = new Date().toISOString();
  const list: AssessmentDefinition[] = [];

  // 1. All 45 Theory Lecture Tests
  for (const lec of THEORY_LECTURES) {
    const id = `cse407-lec-${String(lec.lectureNumber).padStart(2, '0')}`;
    const specs = LECTURE_SPECIFIC_SPECS[lec.lectureNumber] ?? [];
    const questions = toQuestions(id, lec.coMapped, specs);
    const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

    list.push({
      id,
      kind: 'lecture',
      courseCode: 'CSE407',
      unitNumber: lec.unitNumber,
      lectureNumber: lec.lectureNumber,
      title: `Lecture ${String(lec.lectureNumber).padStart(2, '0')} Test`,
      subtitle: lec.topic,
      topicsCovered: lec.keyConcepts,
      instructions:
        'Read each question carefully. Select the best answer based strictly on this lecture’s concepts, then submit your responses to record your attempt.',
      settings: {
        maxMarks: totalMarks,
        durationMinutes: 15,
        passingPercentage: 50,
        maxAttempts: 2,
        retakePolicy: 'best_score',
        resultVisibility: 'immediate_with_explanations',
      },
      approvalStatus: 'pending_faculty_approval',
      isPublished: false,
      questions,
      updatedAt: now,
    });
  }

  // 2. All 5 Theory Unit-End Tests
  for (const unit of THEORY_UNITS) {
    const id = `cse407-unit-${unit.unitNumber}`;
    const specs = UNIT_TEST_SPECS[unit.unitNumber] ?? [];
    const questions = toQuestions(id, unit.primaryCOs.join(', '), specs);
    const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

    list.push({
      id,
      kind: 'unit',
      courseCode: 'CSE407',
      unitNumber: unit.unitNumber,
      title: `Unit ${unit.roman} Assessment — ${unit.title}`,
      subtitle: `Comprehensive Unit-End Test covering Lectures ${unit.lectureRange[0]}–${unit.lectureRange[1]}`,
      topicsCovered: unit.keyTopics,
      instructions:
        'This mandatory unit-end assessment evaluates concepts across all lectures in this unit. Complete all questions and submit before the timer expires.',
      settings: {
        maxMarks: totalMarks,
        durationMinutes: 30,
        passingPercentage: 50,
        maxAttempts: 2,
        retakePolicy: 'best_score',
        resultVisibility: 'immediate_with_explanations',
        requireLectureTestsCompleted: true,
      },
      approvalStatus: 'pending_faculty_approval',
      isPublished: false,
      questions,
      updatedAt: now,
    });
  }

  // 3. All 15 Separate Lab Session Practical Assessments (CSE407P)
  for (const lab of LAB_SESSIONS) {
    const id = `cse407p-lab-${String(lab.labNumber).padStart(2, '0')}`;
    const specs = LAB_ASSESSMENT_SPECS[lab.labNumber] ?? [];
    const questions = toQuestions(id, lab.coMapped, specs);
    const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

    list.push({
      id,
      kind: 'lab',
      courseCode: 'CSE407P',
      labNumber: lab.labNumber,
      title: `Lab ${String(lab.labNumber).padStart(2, '0')} Practical Assessment`,
      subtitle: lab.experimentTitle,
      topicsCovered: lab.toolsSuggested,
      instructions:
        'Assess your hands-on experiment understanding, code implementation choices, and lab observations for this CSE407P session.',
      settings: {
        maxMarks: totalMarks,
        durationMinutes: 20,
        passingPercentage: 50,
        maxAttempts: 2,
        retakePolicy: 'best_score',
        resultVisibility: 'immediate_with_explanations',
      },
      approvalStatus: 'pending_faculty_approval',
      isPublished: false,
      questions,
      updatedAt: now,
    });
  }

  // 4. Separate Lab-Level Comprehensive Assessment (CSE407P)
  const capstoneQuestions = toQuestions('cse407p-capstone', 'CO1–CO5', [
    {
      type: 'code',
      prompt: 'Across PyTorch/TensorFlow practicals in CSE407P, why must validation/inference loops run inside `torch.no_grad()` (or `training=False`)?',
      options: ['Disables gradient tracking to save GPU memory and ensures Dropout/BatchNorm run in deterministic evaluation mode', 'Speeds up backpropagation during training', 'Deletes model weights after prediction', 'Converts tensors into strings'],
      correct: 0,
      explanation: 'Evaluation mode stabilizes normalization layers and avoids unnecessary activation graph allocation.',
    },
    {
      type: 'observation',
      prompt: 'When comparing your Autoencoder (Lab 2), VAE (Lab 3), GAN (Lab 4), and Stable Diffusion (Lab 8) experiments, which progression is accurate?',
      options: ['Deterministic compression → Regularized probabilistic latent space → Adversarial sharp synthesis → Iterative latent denoising with text conditioning', 'Text conditioning → Linear regression → Autoencoder → Random search', 'All four models require paired class labels to train', 'None of the four use neural networks'],
      correct: 0,
      explanation: 'Synthesizes the full experimental arc of CSE407P.',
    },
    {
      type: 'application',
      prompt: 'Before deploying a final CSE407P Streamlit/Flask application, which security & reliability checklist is complete?',
      options: ['Secrets in env vars, cached model loading, validated user inputs, graceful error handling, and transparent AI disclaimers', 'Hardcoded API keys, no error handling, reloading weights every click, and hidden AI authorship', 'Disabling HTTPS and printing tracebacks', 'Uploading student PII to public endpoints'],
      correct: 0,
      explanation: 'Reflects responsible full-stack Generative AI engineering.',
    },
  ]);

  list.push({
    id: 'cse407p-capstone',
    kind: 'lab',
    courseCode: 'CSE407P',
    title: 'CSE407P Laboratory Comprehensive Assessment',
    subtitle: 'Course-level practical evaluation across Weeks 1–12',
    topicsCovered: ['Environment & Deep Learning Setup', 'Autoencoders, VAEs & GANs', 'Transformers & Diffusion', 'Deployment & Responsible AI'],
    instructions:
      'Optional faculty-published comprehensive laboratory evaluation spanning practical skills from CSE407P Weeks 1 through 12.',
    settings: {
      maxMarks: capstoneQuestions.reduce((s, q) => s + q.marks, 0),
      durationMinutes: 30,
      passingPercentage: 50,
      maxAttempts: 1,
      retakePolicy: 'single_attempt',
      resultVisibility: 'immediate_with_explanations',
    },
    approvalStatus: 'pending_faculty_approval',
    isPublished: false,
    questions: capstoneQuestions,
    updatedAt: now,
  });

  return list;
}
