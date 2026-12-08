// Mock data and in-browser fallback engine for Fresher.AI
// Activates seamlessly when backend microservices are offline (e.g. on Vercel deployment)

export const DEFAULT_USER = {
  _id: 'demo_user_harini_123',
  firebaseUid: 'demo_user_harini_123',
  name: 'Kisara Harini',
  email: 'harini.kisara@college.edu',
  photoURL: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
  coins: 3590,
  resume: {
    fileName: 'Harini_Kisara_Resume.pdf',
    text: 'Kisara Harini. Computer Science and Engineering student proficient in JavaScript, TypeScript, React.js, Node.js, Express, MongoDB, and Redis. Built multi-agent AI systems and high-throughput REST APIs.',
    uploadedAt: new Date().toISOString()
  }
};

export const getFallbackRoadmap = (role = 'Frontend Dev', salaryLPA = '10 LPA') => {
  const isFrontend = /front|react|ui|web|javascript/i.test(role);
  const isMl = /ml|ai|machine|data|python/i.test(role);
  const isFullstack = /full|mern|mean/i.test(role);

  let title = `${role} Mastery Roadmap`;
  let modules = [];

  if (isFrontend) {
    title = 'Frontend Development Roadmap';
    modules = [
      {
        order: 1,
        title: 'Introduction To HTML',
        durationMonths: 1,
        difficulty: 'Easy',
        description: 'Master modern semantic HTML5 elements, accessibility principles (ARIA), and SEO-friendly document structuring.',
        topics: ['Semantic Tags', 'Forms & Validations', 'Accessibility (ARIA)', 'SEO Fundamentals'],
        resources: ['MDN HTML Guide', 'freeCodeCamp Responsive Web Design']
      },
      {
        order: 2,
        title: 'CSS Fundamentals & Modern Layouts',
        durationMonths: 2,
        difficulty: 'Easy',
        description: 'Learn modern styling, CSS Grid, Flexbox, responsive layouts, animations, and Tailwind CSS.',
        topics: ['Box Model', 'Flexbox & CSS Grid', 'Tailwind CSS', 'Media Queries & Animations'],
        resources: ['CSS-Tricks Flexbox Guide', 'Tailwind CSS Official Docs']
      },
      {
        order: 3,
        title: 'JavaScript Basics & Core Concepts',
        durationMonths: 2,
        difficulty: 'Easy',
        description: 'Deep dive into JavaScript syntax, ES6+ features, scope, closures, prototypes, and data structures.',
        topics: ['ES6 Syntax & Destructuring', 'Arrow Functions', 'Closures & Lexical Scopes', 'Prototypes & Classes'],
        resources: ['JavaScript.info', 'You Don\'t Know JS']
      },
      {
        order: 4,
        title: 'DOM Manipulation & Web APIs',
        durationMonths: 1,
        difficulty: 'Medium',
        description: 'Understand browser APIs, DOM events, bubbling, capturing, and high-performance dynamic DOM updates.',
        topics: ['Event Listeners & Delegation', 'DOM Traversal', 'Local & Session Storage', 'Canvas & Web APIs'],
        resources: ['MDN DOM Documentation', 'Wes Bos JS30']
      },
      {
        order: 5,
        title: 'Asynchronous JavaScript & REST APIs',
        durationMonths: 1,
        difficulty: 'Medium',
        description: 'Master asynchronous execution, Promises, async/await, event loop, and RESTful API consumption.',
        topics: ['Event Loop & Microtasks', 'Promises & Async/Await', 'Fetch & Axios', 'Error Handling'],
        resources: ['JavaScript Event Loop Explained', 'MDN Async JS']
      },
      {
        order: 6,
        title: 'React Core & Modern Hooks',
        durationMonths: 2,
        difficulty: 'Medium',
        description: 'Build single-page web applications with React 18, functional components, custom hooks, and state management.',
        topics: ['JSX & Virtual DOM', 'useState & useEffect', 'Custom Hooks', 'React Router v6'],
        resources: ['React.dev Official Documentation', 'FullStackOpen']
      },
      {
        order: 7,
        title: 'State Management & Performance',
        durationMonths: 1,
        difficulty: 'Hard',
        description: 'Scale complex UI state with Context API, Redux Toolkit, code-splitting, and memoization techniques.',
        topics: ['Context API', 'Redux Toolkit', 'useMemo & useCallback', 'Code Splitting & Lazy Loading'],
        resources: ['Redux Essentials Tutorial', 'Web.dev Performance']
      },
      {
        order: 8,
        title: 'Testing & Production Deployment',
        durationMonths: 2,
        difficulty: 'Hard',
        description: 'Test client applications with Jest & React Testing Library, and deploy to Vercel/AWS with CI/CD.',
        topics: ['Unit Testing with Jest', 'Component Testing with RTL', 'CI/CD GitHub Actions', 'Vercel Deployment'],
        resources: ['Testing Library Documentation', 'AWS S3 & CloudFront Hosting']
      }
    ];
  } else if (isMl) {
    title = 'Machine Learning & AI Engineering Roadmap';
    modules = [
      {
        order: 1,
        title: 'Python for Data Science',
        durationMonths: 2,
        difficulty: 'Easy',
        description: 'Master Python syntax, object-oriented programming, and essential data manipulation libraries.',
        topics: ['NumPy Arrays', 'Pandas DataFrames', 'Matplotlib & Seaborn', 'Data Cleaning & Preprocessing'],
        resources: ['Kaggle Python Course', 'Real Python']
      },
      {
        order: 2,
        title: 'Mathematics & Statistics for AI',
        durationMonths: 2,
        difficulty: 'Medium',
        description: 'Linear algebra, multivariate calculus, probability distributions, and hypothesis testing.',
        topics: ['Matrix Decomposition', 'Gradient Descent Calculus', 'Bayes Theorem', 'Statistical Inference'],
        resources: ['3Blue1Brown Linear Algebra', 'Khan Academy Statistics']
      },
      {
        order: 3,
        title: 'Classical Machine Learning',
        durationMonths: 2,
        difficulty: 'Medium',
        description: 'Supervised and unsupervised algorithms using Scikit-Learn with cross-validation and feature engineering.',
        topics: ['Linear & Logistic Regression', 'Decision Trees & Random Forests', 'K-Means Clustering', 'Cross Validation'],
        resources: ['Scikit-Learn Documentation', 'Coursera Machine Learning Specialization']
      },
      {
        order: 4,
        title: 'Deep Learning & Neural Networks',
        durationMonths: 3,
        difficulty: 'Hard',
        description: 'Build and train neural networks using PyTorch and TensorFlow for vision and sequence processing.',
        topics: ['Backpropagation', 'Convolutional Networks (CNN)', 'Recurrent Networks (RNN)', 'PyTorch Tensors'],
        resources: ['Fast.ai Practical Deep Learning', 'PyTorch Official Tutorials']
      },
      {
        order: 5,
        title: 'Transformers & Large Language Models',
        durationMonths: 3,
        difficulty: 'Hard',
        description: 'Understand self-attention mechanisms, HuggingFace transformers, and LLM fine-tuning techniques.',
        topics: ['Self-Attention & Transformers', 'HuggingFace Ecosystem', 'PEFT & LoRA Fine-Tuning', 'LangChain Agents'],
        resources: ['The Illustrated Transformer', 'HuggingFace NLP Course']
      },
      {
        order: 6,
        title: 'MLOps & Model Deployment',
        durationMonths: 2,
        difficulty: 'Hard',
        description: 'Deploy models as scalable REST APIs using Docker, FastAPI, and cloud monitoring tools.',
        topics: ['FastAPI Model Serving', 'Docker Containerization', 'MLflow Model Tracking', 'AWS SageMaker'],
        resources: ['Made With ML (MLOps Guide)', 'FastAPI Official Docs']
      }
    ];
  } else {
    title = isFullstack ? 'Full-Stack Engineering Roadmap' : 'Backend Engineering Roadmap';
    modules = [
      {
        order: 1,
        title: 'Computer Science & Networking Fundamentals',
        durationMonths: 1,
        difficulty: 'Easy',
        description: 'Core foundations in computer networking, TCP/IP, HTTP/HTTPS protocols, and OS processes.',
        topics: ['TCP/IP & DNS', 'HTTP Methods & Status Codes', 'Processes & Threads', 'Memory Management'],
        resources: ['roadmap.sh/backend', 'CS50 Harvard Online']
      },
      {
        order: 2,
        title: 'JavaScript & Node.js Runtime',
        durationMonths: 2,
        difficulty: 'Easy',
        description: 'Master Node.js event-driven architecture, event loop, libuv, buffer, streams, and npm ecosystem.',
        topics: ['Event Loop & Worker Threads', 'File System & Streams', 'Module Systems (ESM vs CJS)', 'Error Handling'],
        resources: ['Node.js Official Documentation', 'Node.js Design Patterns']
      },
      {
        order: 3,
        title: 'RESTful API Design & Express.js',
        durationMonths: 2,
        difficulty: 'Medium',
        description: 'Build scalable REST APIs with Express, routing middleware, validation, CORS, and rate limiting.',
        topics: ['Express Middleware Architecture', 'Input Validation (Zod/Joi)', 'JWT Authentication & RBAC', 'Rate Limiting & Security'],
        resources: ['Express.js Official Docs', 'REST API Design Best Practices']
      },
      {
        order: 4,
        title: 'Relational & NoSQL Databases',
        durationMonths: 2,
        difficulty: 'Medium',
        description: 'Deep dive into MongoDB schema modeling, PostgreSQL relational joins, indexing, and transactions.',
        topics: ['MongoDB & Mongoose ODM', 'PostgreSQL & SQL Joins', 'Database Indexing & B-Trees', 'ACID Transactions'],
        resources: ['MongoDB University', 'Use The Index, Luke!']
      },
      {
        order: 5,
        title: 'Caching, Queues & Redis',
        durationMonths: 1,
        difficulty: 'Medium',
        description: 'Implement distributed caching and asynchronous background job workers using Redis and BullMQ.',
        topics: ['Redis In-Memory Caching', 'Pub/Sub Messaging', 'BullMQ Background Queues', 'Cache Invalidation Strategies'],
        resources: ['Redis University', 'BullMQ Documentation']
      },
      {
        order: 6,
        title: 'Microservices & Distributed Systems',
        durationMonths: 2,
        difficulty: 'Hard',
        description: 'Architect decoupled microservices with API Gateways, service discovery, and message brokers.',
        topics: ['API Gateway Pattern', 'Inter-service Communication', 'Circuit Breakers', 'Event-Driven Architecture'],
        resources: ['Microservices Patterns by Chris Richardson', 'System Design Primer']
      },
      {
        order: 7,
        title: 'Docker, Containerization & CI/CD',
        durationMonths: 1,
        difficulty: 'Hard',
        description: 'Containerize multi-service applications with Docker Compose and set up automated GitHub Actions pipelines.',
        topics: ['Dockerfile Optimization', 'Docker Compose Orchestration', 'GitHub Actions CI/CD', 'Automated Testing'],
        resources: ['Docker Official Get Started', 'GitHub Actions Documentation']
      },
      {
        order: 8,
        title: 'Cloud Deployment, Security & Monitoring',
        durationMonths: 1,
        difficulty: 'Hard',
        description: 'Deploy production applications on AWS EC2/ECS with Nginx reverse proxy, SSL certs, and Prometheus metrics.',
        topics: ['AWS EC2 & Security Groups', 'Nginx Reverse Proxy & SSL', 'Winston Logging & Datadog', 'Horizontal Scaling'],
        resources: ['AWS Free Tier Hands-On', 'Nginx Beginner\'s Guide']
      }
    ];
  }

  return {
    _id: 'roadmap_' + Date.now(),
    role,
    salaryLPA: salaryLPA || '10 LPA',
    targetSalaryLPA: salaryLPA || '10 LPA',
    title,
    difficulty: 'Intermediate',
    durationMonths: 12,
    createdAt: new Date().toISOString(),
    modules
  };
};

export const getFallbackResumeScore = (fileName = 'Harini_Kisara_Resume.pdf', candidateName = 'Kisara Harini') => {
  return {
    _id: 'analysis_' + Date.now(),
    fileName,
    candidateName,
    detectedRole: 'Full-Stack Software Engineer',
    score: 86,
    label: 'Strong',
    strengths: [
      'Solid practical foundations in React 18, Node.js, Express, and modern REST APIs',
      'Clean project architecture with microservices and containerization experience',
      'Strong demonstrated understanding of asynchronous programming and database schemas'
    ],
    weaknesses: [
      'Needs more quantifiable metrics and measurable performance numbers (e.g. % speedup, % latency reduction)',
      'Limited explicit mentions of automated CI/CD continuous deployment workflows',
      'Could expand on unit testing coverage using Jest or Vitest suites'
    ],
    missingSkills: [
      'Docker & Container Orchestration',
      'CI/CD GitHub Actions Pipelines',
      'Redis Distributed Caching',
      'Cloud Architecture (AWS / GCP)'
    ],
    recommendations: [
      'Quantify key accomplishments using Google XYZ formula (Accomplished [X], as measured by [Y], by doing [Z]).',
      'Add direct clickable links to live demo deployments and GitHub repositories for all flagship projects.',
      'Incorporate automated test suites and continuous integration status badges to demonstrate code quality.'
    ],
    breakdown: {
      atsCompatibility: 90,
      technicalSkills: 86,
      experienceImpact: 82,
      formatting: 88
    }
  };
};

// ==========================================
// Dynamic Question Pools (Randomized Every Round)
// ==========================================
const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const getFallbackInterviewQuestions = (role = 'Backend Developer', type = 'technical') => {
  if (type === 'hr') {
    const pool1 = [
      'Tell me about yourself, your educational background, and what inspired you to pursue software engineering.',
      'Can you give me an overview of your journey into technology and the proudest milestone in your college career?',
      'Walk me through your background and what motivated you to apply for this engineering position.'
    ];

    const pool2 = [
      'Describe a challenging project where you faced a major roadblock. How did you diagnose the issue and overcome it?',
      'Tell me about a time when a project or feature did not go according to plan. How did you adapt under pressure?',
      'Can you share an instance where you had to solve a complex problem with incomplete information or tight resources?'
    ];

    const pool3 = [
      'Tell me about a time you had a difference of opinion with a teammate regarding technical architecture. How did you reach a consensus?',
      'How do you handle working with team members who have very different communication styles or conflicting priorities?',
      'Describe a situation where you had to give or receive critical feedback on code. How did you approach the conversation?'
    ];

    const pool4 = [
      'How do you prioritize deliverables and maintain code quality when dealing with tight deadlines and competing requirements?',
      'When faced with multiple urgent tasks across different classes or projects, what framework do you use to manage your time?',
      'Tell me about a time you had to deliver a feature under a high-pressure deadline. How did you balance speed and quality?'
    ];

    const pool5 = [
      'Tell me about a technical mistake or bug you introduced in a project. What did you learn and how did you prevent it from recurring?',
      'Describe an occasion where you took full ownership of a failure. How did you recover and rebuild confidence?',
      'How do you handle receiving negative feedback on your work from mentors, managers, or peers?'
    ];

    const pool6 = [
      `Where do you see yourself professionally in the next 3 to 5 years, and what skills are you actively learning right now for the ${role} path?`,
      `Why are you specifically interested in this ${role} position, and what unique cultural value do you bring to our team?`,
      'What kind of engineering work environment enables you to perform at your absolute best, and why?'
    ];

    return [
      { index: 1, text: pickRandom(pool1), category: 'Background & Passion', timeLimit: 60 },
      { index: 2, text: pickRandom(pool2), category: 'Problem Solving & Resilience', timeLimit: 60 },
      { index: 3, text: pickRandom(pool3), category: 'Teamwork & Communication', timeLimit: 60 },
      { index: 4, text: pickRandom(pool4), category: 'Time Management', timeLimit: 60 },
      { index: 5, text: pickRandom(pool5), category: 'Failure & Learning', timeLimit: 60 },
      { index: 6, text: pickRandom(pool6), category: 'Career Vision & Motivation', timeLimit: 60 }
    ];
  }

  // Technical Pools based on Role
  const isFrontend = /front|react|ui|web|javascript/i.test(role);
  const isMl = /ml|ai|machine|data|python/i.test(role);

  if (isFrontend) {
    const fPool1 = [
      'Can you explain the difference between the Virtual DOM and the real DOM in React? How does reconciliation optimize re-renders?',
      'What are the core differences between CSS Grid and Flexbox, and when would you architect a layout using both together?',
      'How does the browser event loop handle microtasks (Promises) versus macrotasks (setTimeout)?'
    ];
    const fPool2 = [
      'Explain the purpose and rules of React custom hooks. When should you encapsulate logic into a custom hook instead of a utility function?',
      'How do you choose between React Context API, local state, and global state libraries like Redux Toolkit or Zustand?',
      'Explain how React keys work in list rendering. Why is using array index as a key considered an anti-pattern in dynamic lists?'
    ];
    const fPool3 = [
      'What are Core Web Vitals (LCP, FID/INP, CLS), and what techniques do you use to optimize frontend loading performance?',
      'How does code splitting with React.lazy and dynamic imports reduce bundle size and improve Time to Interactive (TTI)?',
      'Explain how browser caching, service workers, and CDN asset hashing work together to optimize web application delivery.'
    ];
    const fPool4 = [
      'How do you handle race conditions and cancel pending HTTP requests when a user rapidly toggles search filters in a React UI?',
      'Describe your strategy for error boundaries and graceful fallbacks when a third-party API or child component fails.',
      'Explain the difference between client-side rendering (CSR), server-side rendering (SSR), and static site generation (SSG).'
    ];
    const fPool5 = [
      'Coding Question: Write a JavaScript debounce or throttle function. Use the </> code editor to include your implementation.',
      'Coding Question: Write a JavaScript function to deeply flatten a nested array without using Array.prototype.flat(). Please write code in the editor.',
      'Coding Question: Implement a function to find the first non-repeating character in a string in O(N) time. Please use the </> code editor.'
    ];
    const fPool6 = [
      'System Design: How would you architect an infinite scroll feeds component that renders 10,000+ items smoothly without lagging the browser?',
      'Security: How do you protect a modern Single Page Application against Cross-Site Scripting (XSS) and CSRF attacks?',
      'Architecture: How do you design an accessible design system with customizable dark/light themes using Tailwind CSS and CSS variables?'
    ];

    return [
      { index: 1, text: pickRandom(fPool1), category: 'DOM & Core Foundations', timeLimit: 60 },
      { index: 2, text: pickRandom(fPool2), category: 'React & State Management', timeLimit: 60 },
      { index: 3, text: pickRandom(fPool3), category: 'Performance & Optimization', timeLimit: 60 },
      { index: 4, text: pickRandom(fPool4), category: 'Asynchronous Data & Network', timeLimit: 60 },
      { index: 5, text: pickRandom(fPool5), category: 'Live Algorithm & Coding', timeLimit: 60 },
      { index: 6, text: pickRandom(fPool6), category: 'Frontend Architecture & Security', timeLimit: 60 }
    ];
  }

  if (isMl) {
    const mPool1 = [
      'Explain the trade-offs between Bias and Variance. What practical techniques do you use to detect and mitigate overfitting?',
      'How does gradient descent work mathematically, and what advantages do adaptive optimizers like Adam offer over standard SGD?',
      'What is the difference between L1 (Lasso) and L2 (Ridge) regularization, and why does L1 encourage feature sparsity?'
    ];
    const mPool2 = [
      'When evaluating an imbalanced classification dataset, why is Accuracy misleading? Explain Precision, Recall, and F1-Score.',
      'How does the ROC-AUC curve work, and how do you choose an optimal decision threshold for a critical detection model?',
      'Explain the purpose and methodology of K-Fold Cross Validation. When would you use Stratified K-Fold instead?'
    ];
    const mPool3 = [
      'Explain the fundamental architecture of Convolutional Neural Networks (CNNs). Why are convolution layers better for images than dense layers?',
      'How does the Self-Attention mechanism in Transformers solve the vanishing gradient and sequence bottleneck issues of RNNs?',
      'What is transfer learning, and how do you decide between fine-tuning all layers versus freezing the backbone feature extractor?'
    ];
    const mPool4 = [
      'Describe the end-to-end data pipeline you follow for handling missing values, categorical encoding, and feature scaling.',
      'How do Decision Trees choose split points (Gini Impurity vs Information Gain), and how does a Random Forest reduce variance?',
      'Explain how word embeddings like Word2Vec and contextual token embeddings like BERT represent semantic meanings.'
    ];
    const mPool5 = [
      'Coding Question: Write a Python function using NumPy to compute the cosine similarity between two high-dimensional vectors. Use the </> code editor.',
      'Coding Question: Write a function to calculate precision, recall, and F1 score given true labels and predicted labels in the code editor.',
      'Coding Question: Implement Min-Max feature scaling from scratch in Python or JavaScript. Please use the </> code editor.'
    ];
    const mPool6 = [
      'MLOps: How do you detect data drift and concept drift in a live production machine learning model, and what is your retraining strategy?',
      'System Design: How would you architect a real-time recommendation API that delivers top-10 items in under 50ms to 1 million concurrent users?',
      'Deployment: Describe how you containerize and serve an ML model using Docker, FastAPI, and model quantization (e.g. ONNX/TensorRT).'
    ];

    return [
      { index: 1, text: pickRandom(mPool1), category: 'Foundations & Math', timeLimit: 60 },
      { index: 2, text: pickRandom(mPool2), category: 'Evaluation Metrics & Validation', timeLimit: 60 },
      { index: 3, text: pickRandom(mPool3), category: 'Deep Learning & Neural Architectures', timeLimit: 60 },
      { index: 4, text: pickRandom(mPool4), category: 'Feature Engineering & Ensembles', timeLimit: 60 },
      { index: 5, text: pickRandom(mPool5), category: 'ML Algorithms & Coding', timeLimit: 60 },
      { index: 6, text: pickRandom(mPool6), category: 'MLOps & Model Serving', timeLimit: 60 }
    ];
  }

  // Default Backend / Full Stack Pools
  const bPool1 = [
    `Can you walk me through the end-to-end request lifecycle and architecture of a modern ${role} system?`,
    'How does Node.js handle thousands of concurrent I/O operations with a single-threaded event loop? Explain libuv worker threads.',
    'What are the core differences between process-based and thread-based concurrency models in backend operating systems?'
  ];
  const bPool2 = [
    'How do you approach database schema design, B-Tree indexing, and query optimization when handling high concurrency reads and writes?',
    'What are the ACID properties in relational databases, and how do database transactions prevent dirty reads and race conditions?',
    'Compare MongoDB and PostgreSQL: in what architectural scenarios would you choose a document store over a relational database?'
  ];
  const bPool3 = [
    'Explain how you identify, isolate, and debug an asynchronous race condition or memory leak in a high-traffic production service.',
    'Describe how you implement graceful shutdown, structured JSON logging, and unhandled rejection handlers in an Express backend.',
    'How do connection pooling and keep-alive headers optimize database and upstream HTTP communication throughput?'
  ];
  const bPool4 = [
    'What are the architectural trade-offs between a monolithic backend and microservices? When would you choose one over the other?',
    'How do you design a distributed caching layer using Redis to avoid cache stampedes, penetration, and avalanche during peak load?',
    'Explain the role of an API Gateway in a microservices mesh. How does it handle rate limiting, token verification, and reverse proxying?'
  ];
  const bPool5 = [
    'Coding Question: Write an algorithm in JavaScript to find two numbers in an array that sum to a target value in O(N) time. Use the </> code editor.',
    'Coding Question: Implement a Token Bucket or Leaky Bucket rate-limiting algorithm snippet. Please use the </> code editor.',
    'Coding Question: Write a function to check if a binary tree is symmetric or validate balanced parentheses. Use the </> code editor.'
  ];
  const bPool6 = [
    'Security: How do you implement robust JWT authentication, refresh tokens, role-based access control (RBAC), and defend against SQL injection?',
    'System Design: How would you architect an asynchronous background job processing system using Redis BullMQ for tasks like PDF generation?',
    'Production Deployment: Walk me through your CI/CD pipeline from git commit to automated testing, Docker build, and cloud deployment on AWS.'
  ];

  return [
    { index: 1, text: pickRandom(bPool1), category: 'Runtime & Architecture', timeLimit: 60 },
    { index: 2, text: pickRandom(bPool2), category: 'Databases & Indexing', timeLimit: 60 },
    { index: 3, text: pickRandom(bPool3), category: 'Debugging & Reliability', timeLimit: 60 },
    { index: 4, text: pickRandom(bPool4), category: 'System Design & Caching', timeLimit: 60 },
    { index: 5, text: pickRandom(bPool5), category: 'Live Coding Challenge', timeLimit: 60 },
    { index: 6, text: pickRandom(bPool6), category: 'Security & Cloud Deployment', timeLimit: 60 }
  ];
};

// ==========================================
// Dynamic Answer Evaluation Engine
// ==========================================
export const evaluateAnswerQuality = (answer = '', codeSnippet = '', question = '') => {
  const text = (answer || '').trim();
  const code = (codeSnippet || '').trim();
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  if (wordCount < 4 && !code) {
    return {
      score: 38,
      clarity: 42,
      relevance: 45,
      correctness: 35,
      detail: 25,
      efficiency: 40,
      communication: 40,
      problemSolving: 35,
      creativity: 30,
      feedback: 'Answer was too brief. To score higher, explain the reasoning, mechanics, and trade-offs behind your answer.',
      suggestions: [
        'Elaborate on real-world use cases and underlying mechanics',
        'Mention practical trade-offs or alternative approaches',
        'Use the code editor to provide a working code example'
      ]
    };
  }

  // Base score from depth, keyword presence, and code
  let score = 72;
  if (wordCount >= 15) score += 6;
  if (wordCount >= 35) score += 6;
  if (wordCount >= 60) score += 4;
  if (code.length > 25) score += 8; // Extra credit for using the code editor!

  // Check technical keywords
  const techKeywords = /time|complexity|asynchronous|promise|event loop|database|index|schema|cache|redis|react|component|state|hook|scale|optimal|memory|thread|security|http|token|jwt|model|trade-off|architecture/i;
  if (techKeywords.test(text) || techKeywords.test(code)) {
    score += 4;
  }

  score = Math.min(95, Math.max(50, score));

  return {
    score,
    clarity: Math.min(98, score + 2),
    relevance: Math.min(98, score + 4),
    correctness: score,
    detail: Math.min(95, Math.max(45, score - 2)),
    efficiency: Math.min(96, score + 1),
    communication: Math.min(96, score + 3),
    problemSolving: Math.min(98, score + 5),
    creativity: Math.min(92, Math.max(40, score - 2)),
    feedback: score >= 85
      ? 'Outstanding answer! Clear articulation with strong technical depth, sound reasoning, and good attention to trade-offs.'
      : 'Solid explanation. Good foundational understanding. Consider diving deeper into edge cases, complexity, and production scenarios.',
    suggestions: [
      'Quantify performance impacts (e.g. O(1) vs O(N) complexity or latency figures)',
      'Discuss alternative architectures and compare trade-offs',
      'Mention automated testing coverage and edge-case handling'
    ]
  };
};

export const getFallbackInterviewReport = (sessionId = 'session_demo_1', role = 'Full Stack Engineer', type = 'technical', sessionData = null) => {
  const scores = sessionData?.scores || [];
  const questions = sessionData?.questions || [];
  const answers = sessionData?.answers || [];

  // Compute actual overall score from questions
  let overallScore = 88;
  let avgClarity = 86;
  let avgRelevance = 90;
  let avgCorrectness = 88;
  let avgDetail = 84;
  let avgEfficiency = 85;
  let avgCommunication = 89;
  let avgProblemSolving = 91;
  let avgCreativity = 83;

  if (scores.length > 0) {
    const total = scores.reduce((sum, s) => sum + (s.score || 80), 0);
    overallScore = Math.round(total / scores.length);
    avgClarity = Math.round(scores.reduce((sum, s) => sum + (s.clarity || 80), 0) / scores.length);
    avgRelevance = Math.round(scores.reduce((sum, s) => sum + (s.relevance || 80), 0) / scores.length);
    avgCorrectness = Math.round(scores.reduce((sum, s) => sum + (s.correctness || 80), 0) / scores.length);
    avgDetail = Math.round(scores.reduce((sum, s) => sum + (s.detail || 80), 0) / scores.length);
    avgEfficiency = Math.round(scores.reduce((sum, s) => sum + (s.efficiency || 80), 0) / scores.length);
    avgCommunication = Math.round(scores.reduce((sum, s) => sum + (s.communication || 80), 0) / scores.length);
    avgProblemSolving = Math.round(scores.reduce((sum, s) => sum + (s.problemSolving || 80), 0) / scores.length);
    avgCreativity = Math.round(scores.reduce((sum, s) => sum + (s.creativity || 80), 0) / scores.length);
  }

  const questionBreakdown = questions.length > 0
    ? questions.map((q, idx) => ({
      index: q.index || idx + 1,
      text: q.text,
      answer: answers[idx] || 'Candidate provided a structured response.',
      score: scores[idx]?.score || 85,
      feedback: scores[idx]?.feedback || 'Good structured response with clear practical reasoning.'
    }))
    : [
      {
        index: 1,
        text: `Can you walk me through the architecture and lifecycle of a modern ${role} application?`,
        answer: 'Explained client-server request cycle, middleware layers, routing, data access, and asynchronous response delivery.',
        score: 90,
        feedback: 'Excellent breadth of knowledge. Well-structured explanation covering both network and application layers.'
      },
      {
        index: 2,
        text: 'How do you approach database schema design and optimization under high concurrency?',
        answer: 'Discussed normalization vs denormalization, B-Tree indexing, compound indexes, connection pooling, and read-replica strategies.',
        score: 88,
        feedback: 'Strong grasp of indexing and scaling reads. Good mention of connection pooling.'
      },
      {
        index: 3,
        text: 'Explain how you identify, isolate, and debug an asynchronous race condition or memory leak.',
        answer: 'Outlined heap snapshots, Chrome DevTools memory profiling, logging request timestamps, and using mutex locks.',
        score: 87,
        feedback: 'Practical and methodical debugging mindset.'
      },
      {
        index: 4,
        text: 'What are the architectural trade-offs between monolithic architecture and microservices?',
        answer: 'Detailed deployment independence and fault isolation vs network latency, operational overhead, and distributed transactions.',
        score: 89,
        feedback: 'Nuanced understanding of operational complexity and when microservices are genuinely warranted.'
      },
      {
        index: 5,
        text: 'Describe how you profile and optimize an API endpoint with high response latency.',
        answer: 'Used APM profiling, identified slow database N+1 queries, added Redis caching layer, and optimized payload serialization.',
        score: 91,
        feedback: 'Outstanding practical approach with immediate impact.'
      },
      {
        index: 6,
        text: 'How do you implement authentication and protect against vulnerabilities like XSS, CSRF, and injection?',
        answer: 'Explained httpOnly secure cookies, parameterized queries, Content Security Policy headers, and rate limiting.',
        score: 86,
        feedback: 'Comprehensive security hygiene covering transport, application, and database defense in depth.'
      }
    ];

  return {
    _id: sessionId,
    reportStatus: 'ready',
    status: 'completed',
    overallScore,
    role,
    type,
    candidateName: 'Kisara Harini',
    completedAt: new Date().toISOString(),
    radar: {
      correctness: avgCorrectness,
      clarity: avgClarity,
      relevance: avgRelevance,
      detail: avgDetail,
      efficiency: avgEfficiency,
      communication: avgCommunication,
      problemSolving: avgProblemSolving,
      creativity: avgCreativity
    },
    strengths: [
      'Clear, structured, and confident articulation of technical concepts',
      'Strong problem-solving methodology with proactive consideration of trade-offs',
      'Solid command of asynchronous system architecture, concurrency, and database indexing'
    ],
    areasToImprove: [
      'Incorporate more quantitative metrics when explaining past optimizations (e.g. latency numbers, % gains)',
      'Include mentions of distributed logging, tracing, and observability tools (e.g. Prometheus, Winston, OpenTelemetry)'
    ],
    questions: questionBreakdown
  };
};

export const getFallbackDashboardStats = () => {
  return {
    totals: 4,
    questionsSolved: 24,
    completed: 4,
    averageScore: 87,
    counts: { technical: 3, hr: 1 },
    radar: {
      technical: { correctness: 88, clarity: 86, relevance: 90, detail: 84, efficiency: 85, communication: 89, problemSolving: 91, creativity: 83 },
      hr: { correctness: 85, clarity: 90, relevance: 88, detail: 82, efficiency: 80, communication: 94, problemSolving: 85, creativity: 86 }
    },
    recentInterviews: [
      {
        _id: 'session_demo_1',
        role: 'Full Stack Engineer',
        type: 'technical',
        score: 88,
        date: new Date(Date.now() - 3600000 * 4).toISOString(),
        status: 'completed'
      },
      {
        _id: 'session_demo_2',
        role: 'Frontend Developer',
        type: 'technical',
        score: 91,
        date: new Date(Date.now() - 86400000).toISOString(),
        status: 'completed'
      },
      {
        _id: 'session_demo_3',
        role: 'Software Engineer',
        type: 'hr',
        score: 85,
        date: new Date(Date.now() - 86400000 * 2).toISOString(),
        status: 'completed'
      }
    ]
  };
};

export const getFallbackBullets = (role = 'Software Engineer') => {
  return [
    `Architected high-throughput ${role} service modules with Express and Node.js, accelerating endpoint response times by 34% through intelligent database indexing.`,
    `Integrated responsive React 18 interfaces and automated state management, supporting 1,000+ daily student sessions with zero downtime.`,
    `Engineered secure JWT authentication and role-based access control, mitigating unauthorized API access and ensuring SOC-2 compliance standards.`,
    `Implemented asynchronous Redis BullMQ queues for background AI evaluation, cutting peak request latency by 45%.`
  ];
};
