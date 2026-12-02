// --- Configuration ---
const XP_PER_LEVEL = 100;
let currentQuestion = null;
let totalCount = 0;
let xp = 0;
let level = 1;
let streak = 0;
let correctCount = 0;
let wrongTopics = {};
let hintUsed = false;

// DOM Elements
const questionText = document.getElementById('question-text');
const optionsContainer = document.getElementById('options-container');
const nextBtn = document.getElementById('next-btn');
const hintBtn = document.getElementById('hint-btn');
const feedback = document.getElementById('feedback');
const xpSpan = document.getElementById('xp');
const levelSpan = document.getElementById('level');
const streakSpan = document.getElementById('streak');
const progressBar = document.getElementById('progress-bar');
const questionCounter = document.getElementById('question-counter');
const topicTag = document.getElementById('topic-tag');
const gameContainer = document.getElementById('game-container');
const endScreen = document.getElementById('end-screen');
const finalMessage = document.getElementById('final-message');
const weaknessReport = document.getElementById('weakness-report');
const aiStatus = document.getElementById('ai-status');

// --- Fallback Question Bank (Guarantees the app never freezes) ---
const FALLBACK_QUESTIONS = [
    { question: "What is a budget?", options: ["A type of loan", "A plan for saving and spending", "A stock market", "A credit card"], answer: 1, explanation: "A budget is a plan to track income and expenses.", topic: "Budgeting" },
    { question: "What is compound interest?", options: ["Interest on principal only", "Interest on principal + accumulated interest", "A fixed fee", "A one-time payment"], answer: 1, explanation: "Compound interest grows on both principal and past interest.", topic: "Compound Interest" },
    { question: "What is a stock?", options: ["A savings account", "A loan to a company", "A share of ownership", "A government bond"], answer: 2, explanation: "Stocks represent ownership in a company.", topic: "Investing" },
    { question: "Which is a NEED?", options: ["Netflix", "Groceries", "Video game", "Concert"], answer: 1, explanation: "Needs are essentials like food and shelter.", topic: "Budgeting" },
    { question: "What is an emergency fund?", options: ["Money for unexpected expenses", "A credit limit", "An investment", "A tax refund"], answer: 0, explanation: "It covers unexpected costs like medical bills.", topic: "Emergency Funds" },
    { question: "Invest ₹1000 at 10% compound interest for 2 years. Total?", options: ["₹1100", "₹1200", "₹1210", "₹1000"], answer: 2, explanation: "Year 1: ₹1100. Year 2: ₹1210.", topic: "Compound Interest" },
    { question: "What does diversification mean?", options: ["One stock only", "Spreading investments", "Withdrawing money", "Borrowing to invest"], answer: 1, explanation: "Don't put all eggs in one basket.", topic: "Investing" },
    { question: "What is a credit score?", options: ["Bank balance", "A number rating creditworthiness", "Monthly income", "Tax rate"], answer: 1, explanation: "It tells lenders how reliable you are with debt.", topic: "Credit Scores" }
];

// --- 1. LocalStorage: Save/Load Progress ---
function saveProgress() {
    localStorage.setItem('finlit_save', JSON.stringify({ xp, level, streak, correctCount, totalCount, wrongTopics }));
}
function loadProgress() {
    const saved = localStorage.getItem('finlit_save');
    if (saved) {
        try {
            const s = JSON.parse(saved);
            xp = s.xp || 0; level = s.level || 1; streak = s.streak || 0;
            correctCount = s.correctCount || 0; totalCount = s.totalCount || 0;
            wrongTopics = s.wrongTopics || {};
            updateUI();
        } catch (e) { console.error(e); }
    }
}

// --- 2. Leaderboard ---
function addToLeaderboard(score) {
    let board = JSON.parse(localStorage.getItem('finlit_leaderboard') || '[]');
    board.push({ score, date: new Date().toLocaleDateString() });
    board.sort((a, b) => b.score - a.score);
    localStorage.setItem('finlit_leaderboard', JSON.stringify(board.slice(0, 5)));
}

// --- 3. AI Hint ---
async function getAIHint() {
    if (!currentQuestion || hintUsed) return;
    hintUsed = true;
    hintBtn.textContent = "🤖 Asking AI...";
    hintBtn.disabled = true;

    try {
        if (typeof puter === 'undefined' || !puter.ai) throw new Error("Puter not loaded");
        const response = await puter.ai.chat(
            `Finance quiz: "${currentQuestion.question}". Options: ${currentQuestion.options.join(', ')}. Give a ONE sentence hint WITHOUT revealing the answer.`,
            { model: 'gpt-4o-mini' }
        );
        const hintText = typeof response === 'string' ? response : (response?.message?.content || response?.text || "No hint available.");
        feedback.textContent = `💡 Hint: ${hintText}`;
        feedback.className = 'correct';
    } catch (e) {
        // Smart fallback hint using the explanation
        feedback.textContent = `💡 Hint: Think about the core definition — ${currentQuestion.explanation.split('.')[0]}.`;
        feedback.className = 'correct';
    }
}

// --- 4. AI Question Generator ---
async function fetchAIQuestion() {
    aiStatus.style.display = 'block';
    questionText.textContent = "Generating...";
    optionsContainer.innerHTML = '';
    nextBtn.style.display = 'none';
    hintBtn.style.display = 'none';
    topicTag.style.display = 'none';
    feedback.textContent = '';
    hintUsed = false;
    hintBtn.textContent = "💡 Need a hint? Ask AI";
    hintBtn.disabled = false;

    const topics = ["Budgeting", "Compound Interest", "Investing", "Credit Scores", "Emergency Funds", "Taxes", "Retirement", "Stock Market", "Loans"];
    const randomTopic = topics[Math.floor(Math.random() * topics.length)];

    const prompt = `Generate ONE unique multiple-choice finance quiz question for teens about "${randomTopic}". Return ONLY valid JSON with NO markdown, NO explanation outside JSON:
{"question":"...","options":["A","B","C","D"],"answer":0,"explanation":"...","topic":"${randomTopic}"}
The "answer" must be an integer 0-3.`;

    try {
        if (typeof puter === 'undefined') throw new Error("Puter.js not loaded.");
        if (!puter.ai) throw new Error("Puter AI not ready.");

        const response = await puter.ai.chat(prompt, { model: 'gpt-4o-mini' });
        
        let text = typeof response === 'string' ? response : (response?.message?.content || response?.text || JSON.stringify(response));
        text = text.replace(/```json/gi, '').replace(/```/g, '').trim();
        
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error("No JSON found in AI response");
        
        let parsed = JSON.parse(jsonMatch[0]);

        if (!parsed.question || !Array.isArray(parsed.options) || parsed.options.length < 2 || typeof parsed.answer !== 'number') {
            throw new Error("AI returned invalid question structure");
        }

        // Success
        currentQuestion = parsed;
        renderQuestion(parsed);

    } catch (err) {
        console.warn("AI failed, using fallback:", err.message);
        // Fallback
        const fallback = FALLBACK_QUESTIONS[Math.floor(Math.random() * FALLBACK_QUESTIONS.length)];
        currentQuestion = { ...fallback };
        renderQuestion(currentQuestion);
    } finally {
        aiStatus.style.display = 'none';
    }
}

function renderQuestion(q) {
    questionText.textContent = q.question;
    topicTag.textContent = `Topic: ${q.topic || "General"}`;
    topicTag.style.display = 'block';
    questionCounter.textContent = `Question ${totalCount + 1}`;
    optionsContainer.innerHTML = '';

    q.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.textContent = opt;
        btn.onclick = () => selectAnswer(idx, btn);
        optionsContainer.appendChild(btn);
    });

    hintBtn.style.display = 'inline-block';
}

// --- 5. Answer Logic ---
function selectAnswer(selectedIdx, btn) {
    const allBtns = optionsContainer.querySelectorAll('button');
    allBtns.forEach(b => b.disabled = true);
    totalCount++;

    if (selectedIdx === currentQuestion.answer) {
        btn.style.background = '#166534';
        btn.style.borderColor = '#4ade80';
        streak++;
        correctCount++;
        feedback.textContent = `✅ Correct! ${currentQuestion.explanation}`;
        feedback.className = 'correct';
        const xpGain = 20 + (streak * 2); // Streak bonus
        xp += xpGain;
        while (xp >= XP_PER_LEVEL) { level++; xp -= XP_PER_LEVEL; }
        addToLeaderboard(xpGain);
    } else {
        btn.style.background = '#7f1d1d';
        btn.style.borderColor = '#f87171';
        allBtns[currentQuestion.answer].style.background = '#166534';
        allBtns[currentQuestion.answer].style.borderColor = '#4ade80';
        feedback.textContent = `❌ Not quite. ${currentQuestion.explanation}`;
        feedback.className = 'incorrect';
        const t = currentQuestion.topic || "General";
        wrongTopics[t] = (wrongTopics[t] || 0) + 1;
        streak = 0;
    }

    updateUI();
    saveProgress();
    nextBtn.style.display = 'block';
    hintBtn.style.display = 'none';
    progressBar.style.width = `${(totalCount % 10) * 10}%`;
}

// --- 6. Analytics & UI ---
function updateUI() {
    xpSpan.textContent = xp;
    levelSpan.textContent = level;
    streakSpan.textContent = streak;
}

function showEndScreen() {
    gameContainer.style.display = 'none';
    endScreen.style.display = 'block';

    let html = "<strong>📊 Your Learning Report:</strong><br>";
    const topics = Object.keys(wrongTopics);
    if (topics.length === 0) html += "You're a FinLit Pro! No weak spots.";
    else html += "Focus on: " + topics.map(t => `${t} (${wrongTopics[t]} wrong)`).join(', ');

    const board = JSON.parse(localStorage.getItem('finlit_leaderboard') || '[]');
    html += "<br><br><strong>🏆 High Scores:</strong><br>";
    board.forEach((b, i) => { html += `${i+1}. ${b.score} XP (${b.date})<br>`; });

    weaknessReport.innerHTML = html;
    finalMessage.textContent = `Level ${level} • ${correctCount} correct answers`;
}

function resetGame() {
    xp = 0; level = 1; streak = 0; correctCount = 0; totalCount = 0; wrongTopics = {};
    localStorage.removeItem('finlit_save');
    gameContainer.style.display = 'block';
    endScreen.style.display = 'none';
    updateUI();
    fetchAIQuestion();
}

// --- Button Listeners ---
nextBtn.onclick = () => {
    if (totalCount > 0 && totalCount % 10 === 0) showEndScreen();
    else fetchAIQuestion();
};
hintBtn.onclick = getAIHint;

// --- Start ---
loadProgress();
fetchAIQuestion();