// Read-only sample dataset for Guest mode and the admin "Student Preview" (F-D1 / F-D7).
// Nothing in here is stored anywhere.

export const DEMO_SUBJECT_FOLDERS = [
    { id: 'SUB-1', name: 'Data Comm & Networking' },
    { id: 'SUB-2', name: 'Database Systems' },
    { id: 'SUB-3', name: 'Data Structures' },
    { id: 'SUB-4', name: 'Workshop 2' },
];

export const DEMO_DRILL_FILES = [
    {
        id: 'DRILL-104',
        date: '19 Nov 2026',
        topic: 'Data Comm & Networking',
        subtopic: 'Subnet Masking & IP Arithmetic',
        fileName: 'Chapter4_Subnetting_Notes.pdf',
        format: 'MCQ',
        correct: 3,
        total: 5,
        score: 60,
        starsEarned: 1,
        timeSpent: '04:12',
        note: 'Passed 60% target. Review /26 and /28 host calculations.',
        questions: [
            { id: 1, question: '[Subnet Masking & IP Arithmetic] Which subnet mask corresponds to a /26 prefix?', options: ['255.255.255.128', '255.255.255.192', '255.255.255.224', '255.255.255.240'], answer: '255.255.255.192', explanation: '/26 uses 2 bits in the fourth octet (128 + 64 = 192).' },
            { id: 2, question: '[Subnet Masking & IP Arithmetic] How many usable host addresses are in a /26 subnet?', options: ['30', '62', '64', '126'], answer: '62', explanation: '2^6 - 2 = 62 usable host addresses.' },
            { id: 3, question: '[Subnet Masking & IP Arithmetic] Which layer of the OSI model handles IP routing?', options: ['Data Link', 'Network', 'Transport', 'Session'], answer: 'Network', explanation: 'Layer 3 (Network Layer) manages logical IP addressing and routing.' },
            { id: 4, question: '[Subnet Masking & IP Arithmetic] How many bits are in an IPv4 address?', options: ['16', '32', '64', '128'], answer: '32', explanation: 'IPv4 consists of 4 octets = 32 bits.' },
            { id: 5, question: '[Subnet Masking & IP Arithmetic] What is the Transport Layer PDU called?', options: ['Frame', 'Packet', 'Segment', 'Bit'], answer: 'Segment', explanation: 'Layer 4 encapsulates data into TCP/UDP Segments.' }
        ]
    },
    {
        id: 'DRILL-103',
        date: '17 Nov 2026',
        topic: 'Database Systems',
        subtopic: '3NF Normalization & B-Trees',
        fileName: 'DB_Normalization_Slides.pptx',
        format: 'Fill-in-the-Blank',
        correct: 5,
        total: 5,
        score: 100,
        starsEarned: 3,
        timeSpent: '03:10',
        note: 'Perfect 100% score! Earned 3 Stars.',
        questions: [
            { id: 1, question: 'Which normal form removes transitive dependencies? (1NF, 2NF, or 3NF)', answer: '3NF', explanation: 'Third Normal Form (3NF) eliminates transitive dependency.' },
            { id: 2, question: 'What is the lookup time complexity of a balanced B-Tree in Big-O?', answer: 'O(log n)', explanation: 'B-Tree indexing keeps searches balanced at O(log n).' },
            { id: 3, question: 'Which key uniquely identifies each row in a relational table? (Two words)', answer: 'Primary Key', explanation: 'A Primary Key uniquely identifies every record.' },
            { id: 4, question: 'Which SQL command retrieves data from a table?', answer: 'SELECT', explanation: 'SELECT queries records from database tables.' },
            { id: 5, question: 'Does 2NF eliminate partial dependencies? (Yes or No)', answer: 'Yes', explanation: 'Second Normal Form (2NF) removes partial dependencies on composite keys.' }
        ]
    },
    {
        id: 'DRILL-102',
        date: '14 Nov 2026',
        topic: 'Data Structures',
        subtopic: 'Recurrence Relations & Master Method',
        fileName: 'Algo_Week5_MasterTheorem.pdf',
        format: 'MCQ',
        correct: 2,
        total: 5,
        score: 40,
        starsEarned: 0,
        timeSpent: '05:40',
        note: 'Weak subtopic! Practice Master Theorem Case 2 again.',
        questions: [
            { id: 1, question: '[Master Method] For T(n) = 2T(n/2) + n, what is the asymptotic bound?', options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(log n)'], answer: 'O(n log n)', explanation: 'Case 2 applies when a = 2, b = 2, f(n) = n => O(n log n).' },
            { id: 2, question: '[Master Method] What is the time complexity of binary search?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], answer: 'O(log n)', explanation: 'Binary search halves the input size every iteration.' },
            { id: 3, question: '[Master Method] Which data structure follows LIFO order?', options: ['Queue', 'Stack', 'Linked List', 'Heap'], answer: 'Stack', explanation: 'A Stack is Last-In, First-Out (LIFO).' },
            { id: 4, question: '[Master Method] What is the worst-case time complexity of QuickSort?', options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(log n)'], answer: 'O(n^2)', explanation: 'Unbalanced partitions lead to O(n^2) worst-case runtime.' },
            { id: 5, question: '[Master Method] Which traversal visits Left, Root, Right?', options: ['Pre-order', 'In-order', 'Post-order', 'Level-order'], answer: 'In-order', explanation: 'In-order traversal visits Left subtree, Root, then Right subtree.' }
        ]
    }
];
