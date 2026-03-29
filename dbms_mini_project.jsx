import { useState, useRef, useEffect, useCallback } from "react";

// ─── In-Memory Database Engine ────────────────────────────────────────────────
const INITIAL_DB = {
  students: {
    columns: ["id", "name", "age", "department", "gpa", "enrolled"],
    rows: [
      [1, "Aarav Mehta", 20, "Computer Science", 3.8, "2022-08-01"],
      [2, "Priya Sharma", 22, "Electronics", 3.5, "2021-08-01"],
      [3, "Rohan Verma", 21, "Mechanical", 3.2, "2022-01-10"],
      [4, "Sneha Iyer", 23, "Computer Science", 3.9, "2020-08-01"],
      [5, "Karan Patel", 20, "Civil", 2.9, "2022-08-01"],
      [6, "Divya Nair", 22, "Electronics", 3.7, "2021-08-01"],
    ],
  },
  courses: {
    columns: ["course_id", "title", "credits", "instructor", "department"],
    rows: [
      [101, "Data Structures", 4, "Dr. Kapoor", "Computer Science"],
      [102, "Circuit Theory", 3, "Prof. Singh", "Electronics"],
      [103, "Thermodynamics", 4, "Dr. Gupta", "Mechanical"],
      [104, "DBMS", 4, "Dr. Rao", "Computer Science"],
      [105, "Algorithms", 3, "Prof. Joshi", "Computer Science"],
    ],
  },
  enrollments: {
    columns: ["enroll_id", "student_id", "course_id", "grade", "semester"],
    rows: [
      [1, 1, 101, "A", "Fall 2023"],
      [2, 1, 104, "A+", "Fall 2023"],
      [3, 2, 102, "B+", "Fall 2023"],
      [4, 3, 103, "B", "Fall 2023"],
      [5, 4, 101, "A+", "Spring 2023"],
      [6, 4, 105, "A", "Spring 2023"],
      [7, 5, 103, "C+", "Fall 2023"],
      [8, 6, 102, "A", "Fall 2023"],
    ],
  },
  faculty: {
    columns: ["faculty_id", "name", "department", "designation", "email"],
    rows: [
      [1, "Dr. Kapoor", "Computer Science", "Professor", "kapoor@uni.edu"],
      [2, "Prof. Singh", "Electronics", "Assoc. Prof", "singh@uni.edu"],
      [3, "Dr. Gupta", "Mechanical", "Professor", "gupta@uni.edu"],
      [4, "Dr. Rao", "Computer Science", "Professor", "rao@uni.edu"],
      [5, "Prof. Joshi", "Computer Science", "Asst. Prof", "joshi@uni.edu"],
    ],
  },
};

// Simple SQL interpreter
function executeSQL(sql, db) {
  const s = sql.trim();
  const upper = s.toUpperCase();

  // SELECT
  if (upper.startsWith("SELECT")) {
    return handleSelect(s, db);
  }
  // INSERT
  if (upper.startsWith("INSERT")) {
    return handleInsert(s, db);
  }
  // DELETE
  if (upper.startsWith("DELETE")) {
    return handleDelete(s, db);
  }
  // UPDATE
  if (upper.startsWith("UPDATE")) {
    return handleUpdate(s, db);
  }
  // CREATE TABLE
  if (upper.startsWith("CREATE TABLE")) {
    return handleCreate(s, db);
  }
  // DROP TABLE
  if (upper.startsWith("DROP TABLE")) {
    return handleDrop(s, db);
  }
  // SHOW TABLES
  if (upper.startsWith("SHOW TABLES")) {
    const tables = Object.keys(db);
    return {
      columns: ["Tables"],
      rows: tables.map((t) => [t]),
      message: `${tables.length} table(s) found`,
    };
  }
  // DESCRIBE
  if (upper.startsWith("DESC") || upper.startsWith("DESCRIBE")) {
    const parts = s.split(/\s+/);
    const tname = parts[1]?.toLowerCase();
    if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);
    return {
      columns: ["Field", "Type"],
      rows: db[tname].columns.map((c) => [c, "VARCHAR"]),
      message: `Schema for '${tname}'`,
    };
  }
  throw new Error("Unsupported SQL statement. Supported: SELECT, INSERT, UPDATE, DELETE, CREATE TABLE, DROP TABLE, SHOW TABLES, DESCRIBE");
}

function handleSelect(sql, db) {
  // Basic: SELECT cols FROM table [WHERE ...] [ORDER BY ...] [LIMIT n]
  const fromMatch = sql.match(/FROM\s+(\w+)/i);
  if (!fromMatch) throw new Error("Missing FROM clause");
  const tname = fromMatch[1].toLowerCase();
  if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);

  let rows = db[tname].rows.map((r) => [...r]);
  let cols = db[tname].columns;

  // WHERE
  const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER BY|\s+LIMIT|$)/i);
  if (whereMatch) {
    const cond = whereMatch[1].trim();
    rows = applyWhere(rows, cols, cond);
  }

  // ORDER BY
  const orderMatch = sql.match(/ORDER BY\s+(\w+)(\s+DESC)?/i);
  if (orderMatch) {
    const colName = orderMatch[1].toLowerCase();
    const colIdx = cols.findIndex((c) => c.toLowerCase() === colName);
    if (colIdx >= 0) {
      const desc = !!orderMatch[2];
      rows.sort((a, b) => (a[colIdx] > b[colIdx] ? 1 : -1) * (desc ? -1 : 1));
    }
  }

  // LIMIT
  const limitMatch = sql.match(/LIMIT\s+(\d+)/i);
  if (limitMatch) rows = rows.slice(0, parseInt(limitMatch[1]));

  // Columns
  const selectPart = sql.match(/SELECT\s+(.*?)\s+FROM/i)?.[1]?.trim();
  if (selectPart && selectPart !== "*") {
    const selCols = selectPart.split(",").map((c) => c.trim().toLowerCase());
    const colIdxs = selCols.map((sc) => {
      const idx = cols.findIndex((c) => c.toLowerCase() === sc);
      if (idx < 0) throw new Error(`Column '${sc}' not found`);
      return idx;
    });
    rows = rows.map((r) => colIdxs.map((i) => r[i]));
    cols = selCols.map((sc) => cols.find((c) => c.toLowerCase() === sc) || sc);
  }

  return { columns: cols, rows, message: `${rows.length} row(s) returned` };
}

function applyWhere(rows, cols, cond) {
  const ops = [" >= ", " <= ", " != ", " = ", " > ", " < ", " LIKE "];
  let op = ops.find((o) => cond.toUpperCase().includes(o.trim()) && cond.includes(o.trim()));
  if (!op) {
    const likeIdx = cond.toUpperCase().indexOf(" LIKE ");
    if (likeIdx >= 0) op = " LIKE ";
  }
  if (!op) return rows;
  const parts = cond.split(new RegExp(op.trim(), "i")).map((p) => p.trim());
  const colIdx = cols.findIndex((c) => c.toLowerCase() === parts[0].toLowerCase());
  if (colIdx < 0) return rows;
  let val = parts[1].replace(/['"]/g, "");
  const num = Number(val);
  const compareVal = isNaN(num) ? val : num;

  return rows.filter((r) => {
    const cell = r[colIdx];
    const cOp = op.trim().toUpperCase();
    if (cOp === "=") return cell == compareVal;
    if (cOp === "!=") return cell != compareVal;
    if (cOp === ">") return cell > compareVal;
    if (cOp === "<") return cell < compareVal;
    if (cOp === ">=") return cell >= compareVal;
    if (cOp === "<=") return cell <= compareVal;
    if (cOp === "LIKE") {
      const pattern = val.replace(/%/g, ".*").replace(/_/g, ".");
      return new RegExp(`^${pattern}$`, "i").test(String(cell));
    }
    return true;
  });
}

function handleInsert(sql, db) {
  const m = sql.match(/INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
  if (!m) throw new Error("Invalid INSERT syntax. Use: INSERT INTO table (col1,col2) VALUES (v1,v2)");
  const tname = m[1].toLowerCase();
  if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);
  const insertCols = m[2].split(",").map((c) => c.trim().toLowerCase());
  const rawVals = m[3].split(",").map((v) => v.trim().replace(/^['"]|['"]$/g, ""));
  const vals = rawVals.map((v) => (isNaN(Number(v)) ? v : Number(v)));
  const newRow = db[tname].columns.map((col) => {
    const idx = insertCols.indexOf(col.toLowerCase());
    return idx >= 0 ? vals[idx] : null;
  });
  db[tname].rows.push(newRow);
  return { columns: [], rows: [], message: "1 row inserted successfully ✓" };
}

function handleDelete(sql, db) {
  const fromM = sql.match(/FROM\s+(\w+)/i);
  if (!fromM) throw new Error("Missing FROM in DELETE");
  const tname = fromM[1].toLowerCase();
  if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);
  const whereM = sql.match(/WHERE\s+(.+)$/i);
  const before = db[tname].rows.length;
  if (whereM) {
    db[tname].rows = applyWhere(db[tname].rows, db[tname].columns, whereM[1]);
    const deleted = before - db[tname].rows.length;
    db[tname].rows = db[tname].rows; // keep non-matching
    // Actually delete matching rows
    const kept = db[tname].rows;
    const toDelete = applyWhere(
      INITIAL_DB[tname]?.rows || [],
      db[tname].columns,
      whereM[1]
    );
    // Simpler: just filter out
    const condRows = applyWhere(
      [...db[tname].rows, ...[]],
      db[tname].columns,
      whereM[1]
    );
    db[tname].rows = db[tname].rows.filter(
      (r) => !condRows.find((cr) => JSON.stringify(cr) === JSON.stringify(r))
    );
    const actualDeleted = before - db[tname].rows.length;
    return { columns: [], rows: [], message: `${actualDeleted} row(s) deleted ✓` };
  } else {
    db[tname].rows = [];
    return { columns: [], rows: [], message: `${before} row(s) deleted (all) ✓` };
  }
}

function handleUpdate(sql, db) {
  const m = sql.match(/UPDATE\s+(\w+)\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/i);
  if (!m) throw new Error("Invalid UPDATE syntax");
  const tname = m[1].toLowerCase();
  if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);
  const setStr = m[2];
  const whereStr = m[3];
  const setPairs = setStr.split(",").map((s) => {
    const [col, val] = s.split("=").map((x) => x.trim());
    return { col: col.toLowerCase(), val: val.replace(/['"]/g, "") };
  });
  let targetRows = whereStr
    ? applyWhere(db[tname].rows, db[tname].columns, whereStr)
    : db[tname].rows;
  let count = 0;
  db[tname].rows = db[tname].rows.map((row) => {
    if (!targetRows.find((r) => JSON.stringify(r) === JSON.stringify(row)))
      return row;
    count++;
    const newRow = [...row];
    setPairs.forEach(({ col, val }) => {
      const idx = db[tname].columns.findIndex((c) => c.toLowerCase() === col);
      if (idx >= 0) newRow[idx] = isNaN(Number(val)) ? val : Number(val);
    });
    return newRow;
  });
  return { columns: [], rows: [], message: `${count} row(s) updated ✓` };
}

function handleCreate(sql, db) {
  const m = sql.match(/CREATE\s+TABLE\s+(\w+)\s*\(([^)]+)\)/i);
  if (!m) throw new Error("Invalid CREATE TABLE syntax");
  const tname = m[1].toLowerCase();
  if (db[tname]) throw new Error(`Table '${tname}' already exists`);
  const cols = m[2].split(",").map((c) => c.trim().split(/\s+/)[0]);
  db[tname] = { columns: cols, rows: [] };
  return { columns: [], rows: [], message: `Table '${tname}' created ✓` };
}

function handleDrop(sql, db) {
  const m = sql.match(/DROP\s+TABLE\s+(\w+)/i);
  if (!m) throw new Error("Invalid DROP TABLE syntax");
  const tname = m[1].toLowerCase();
  if (!db[tname]) throw new Error(`Table '${tname}' does not exist`);
  delete db[tname];
  return { columns: [], rows: [], message: `Table '${tname}' dropped ✓` };
}

// ─── Icons ─────────────────────────────────────────────────────────────────────
const Icon = ({ name, size = 16 }) => {
  const icons = {
    db: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>,
    table: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>,
    play: <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>,
    clear: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>,
    ai: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z"/><path d="M12 8v8M8 12h8"/></svg>,
    conn: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>,
    check: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>,
    error: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/></svg>,
    copy: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>,
    refresh: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
    schema: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="6" height="4"/><rect x="16" y="3" width="6" height="4"/><rect x="9" y="17" width="6" height="4"/><path d="M5 7v4M19 7v4M8 19H5v-8M16 19h3v-8"/></svg>,
    send: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22,2 15,22 11,13 2,9"/></svg>,
    chevron: <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6"/></svg>,
  };
  return icons[name] || null;
};

// ─── Main App ──────────────────────────────────────────────────────────────────
export default function DBMS() {
  const [db, setDb] = useState(JSON.parse(JSON.stringify(INITIAL_DB)));
  const [activeTable, setActiveTable] = useState("students");
  const [sql, setSql] = useState("SELECT * FROM students WHERE department = 'Computer Science' ORDER BY gpa DESC;");
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("query"); // query | schema | ai
  const [aiInput, setAiInput] = useState("");
  const [aiMessages, setAiMessages] = useState([
    { role: "assistant", text: "Hi! I'm your AI SQL assistant. Ask me to write queries, explain SQL concepts, or optimize your statements." },
  ]);
  const [aiLoading, setAiLoading] = useState(false);
  const [connStatus, setConnStatus] = useState("connected");
  const [expandedTables, setExpandedTables] = useState({ students: true });
  const [history, setHistory] = useState([]);
  const [rowsPerPage] = useState(10);
  const [page, setPage] = useState(0);
  const [execTime, setExecTime] = useState(null);
  const editorRef = useRef(null);
  const aiEndRef = useRef(null);

  useEffect(() => {
    if (aiEndRef.current) aiEndRef.current.scrollIntoView({ behavior: "smooth" });
  }, [aiMessages]);

  const runQuery = useCallback(() => {
    const queries = sql.split(";").map((q) => q.trim()).filter(Boolean);
    const t0 = performance.now();
    const newDb = JSON.parse(JSON.stringify(db));
    try {
      let lastResult = null;
      for (const q of queries) {
        lastResult = executeSQL(q, newDb);
      }
      setDb(newDb);
      setResults(lastResult);
      setError(null);
      setPage(0);
      setExecTime((performance.now() - t0).toFixed(2));
      setHistory((h) => [{ sql, time: new Date().toLocaleTimeString() }, ...h.slice(0, 9)]);
    } catch (e) {
      setError(e.message);
      setResults(null);
      setExecTime(null);
    }
  }, [sql, db]);

  const sendAI = async () => {
    if (!aiInput.trim() || aiLoading) return;
    const userMsg = aiInput.trim();
    setAiInput("");
    setAiMessages((m) => [...m, { role: "user", text: userMsg }]);
    setAiLoading(true);

    const dbSchema = Object.entries(db)
      .map(([t, d]) => `${t}(${d.columns.join(", ")})`)
      .join("; ");

    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: `You are an expert SQL assistant for a university database management system. 
The database schema is: ${dbSchema}.
Sample data is available for: students, courses, enrollments, faculty.
Help users write SQL queries, explain concepts, and optimize statements.
When writing SQL, always use proper syntax compatible with this simple engine.
Keep responses concise and practical. Format SQL in code blocks.`,
          messages: [
            ...aiMessages.filter((m) => m.role !== "assistant" || aiMessages.indexOf(m) > 0).map((m) => ({
              role: m.role,
              content: m.text,
            })),
            { role: "user", content: userMsg },
          ],
        }),
      });
      const data = await resp.json();
      const text = data.content?.map((c) => c.text || "").join("") || "Sorry, I couldn't respond.";
      setAiMessages((m) => [...m, { role: "assistant", text }]);
    } catch {
      setAiMessages((m) => [...m, { role: "assistant", text: "Connection error. Please try again." }]);
    }
    setAiLoading(false);
  };

  const pagedRows = results?.rows?.slice(page * rowsPerPage, (page + 1) * rowsPerPage) || [];
  const totalPages = Math.ceil((results?.rows?.length || 0) / rowsPerPage);

  const insertSQL = (query) => {
    setSql(query);
    setTab("query");
  };

  return (
    <div style={{
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace",
      background: "#0d1117",
      color: "#c9d1d9",
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      fontSize: "13px",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #161b22; }
        ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #58a6ff; }
        .btn { cursor: pointer; border: none; outline: none; transition: all 0.15s; }
        .btn:hover { opacity: 0.85; transform: translateY(-1px); }
        .btn:active { transform: translateY(0); }
        .sidebar-item { cursor: pointer; transition: background 0.12s; border-radius: 4px; }
        .sidebar-item:hover { background: #21262d; }
        .sidebar-item.active { background: #1f3045; color: #58a6ff; }
        .tab-btn { cursor: pointer; transition: all 0.15s; border-bottom: 2px solid transparent; }
        .tab-btn.active { border-bottom-color: #58a6ff; color: #58a6ff; }
        .tab-btn:hover { color: #79c0ff; }
        .result-row:hover { background: #161b22; }
        .ai-msg { animation: fadeIn 0.3s ease; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .hist-item { cursor: pointer; }
        .hist-item:hover { background: #21262d; }
        textarea { resize: none; }
        .pulse { animation: pulse 2s infinite; }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
        .glow { box-shadow: 0 0 12px rgba(88,166,255,0.3); }
      `}</style>

      {/* Top Bar */}
      <div style={{
        background: "#161b22",
        borderBottom: "1px solid #30363d",
        padding: "0 16px",
        height: "48px",
        display: "flex",
        alignItems: "center",
        gap: "16px",
        flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#58a6ff" }}>
          <Icon name="db" size={20} />
          <span style={{ fontWeight: 700, fontSize: "15px", color: "#e6edf3" }}>
            Ghost<span style={{ color: "#58a6ff" }}>DB</span>
          </span>
          <span style={{ color: "#30363d" }}>|</span>
          <span style={{ color: "#8b949e", fontSize: "11px" }}>v1.0 · University Management System</span>
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "12px" }}>
          {/* Connection Status */}
          <div style={{
            display: "flex", alignItems: "center", gap: "6px",
            background: "#0d1117", border: "1px solid #30363d",
            borderRadius: "20px", padding: "4px 12px", fontSize: "11px",
          }}>
            <div style={{
              width: 7, height: 7, borderRadius: "50%",
              background: connStatus === "connected" ? "#3fb950" : "#f85149",
              boxShadow: connStatus === "connected" ? "0 0 6px #3fb950" : "0 0 6px #f85149",
            }} className={connStatus === "connected" ? "pulse" : ""} />
            <span style={{ color: connStatus === "connected" ? "#3fb950" : "#f85149" }}>
              {connStatus === "connected" ? "localhost:5432" : "Disconnected"}
            </span>
          </div>
          <button className="btn" style={{
            background: "#21262d", border: "1px solid #30363d",
            borderRadius: "6px", padding: "5px 10px", color: "#8b949e", fontSize: "11px",
          }} onClick={() => setDb(JSON.parse(JSON.stringify(INITIAL_DB)))}>
            <Icon name="refresh" size={12} /> Reset DB
          </button>
        </div>
      </div>

      {/* Body */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden", minHeight: 0 }}>

        {/* Sidebar */}
        <div style={{
          width: "220px",
          background: "#161b22",
          borderRight: "1px solid #30363d",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          flexShrink: 0,
        }}>
          {/* DB Header */}
          <div style={{ padding: "12px", borderBottom: "1px solid #30363d" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#58a6ff", marginBottom: "4px" }}>
              <Icon name="db" size={14} />
              <span style={{ fontWeight: 600, fontSize: "12px" }}>university_db</span>
            </div>
            <div style={{ color: "#8b949e", fontSize: "10px" }}>{Object.keys(db).length} tables · In-Memory</div>
          </div>

          {/* Tables */}
          <div style={{ flex: 1, overflow: "auto", padding: "8px" }}>
            <div style={{ color: "#8b949e", fontSize: "10px", padding: "4px 6px", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Tables
            </div>
            {Object.entries(db).map(([tname, tdata]) => (
              <div key={tname}>
                <div
                  className={`sidebar-item ${activeTable === tname ? "active" : ""}`}
                  style={{ display: "flex", alignItems: "center", gap: "6px", padding: "5px 6px" }}
                  onClick={() => {
                    setActiveTable(tname);
                    setExpandedTables((e) => ({ ...e, [tname]: !e[tname] }));
                  }}
                >
                  <span style={{ color: expandedTables[tname] ? "#58a6ff" : "#8b949e", fontSize: "9px" }}>▶</span>
                  <Icon name="table" size={13} />
                  <span style={{ flex: 1, fontSize: "12px" }}>{tname}</span>
                  <span style={{ color: "#8b949e", fontSize: "10px" }}>{tdata.rows.length}</span>
                </div>
                {expandedTables[tname] && (
                  <div style={{ paddingLeft: "24px", paddingBottom: "4px" }}>
                    {tdata.columns.map((col) => (
                      <div key={col} style={{ color: "#8b949e", fontSize: "11px", padding: "2px 6px", display: "flex", alignItems: "center", gap: "4px" }}>
                        <span style={{ color: "#388bfd", fontSize: "9px" }}>◆</span> {col}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* History */}
          {history.length > 0 && (
            <div style={{ borderTop: "1px solid #30363d", padding: "8px", maxHeight: "140px", overflow: "auto" }}>
              <div style={{ color: "#8b949e", fontSize: "10px", padding: "2px 0 6px", textTransform: "uppercase", letterSpacing: "0.08em" }}>History</div>
              {history.map((h, i) => (
                <div key={i} className="hist-item" style={{ padding: "3px 4px", borderRadius: "4px" }} onClick={() => setSql(h.sql)}>
                  <div style={{ color: "#58a6ff", fontSize: "10px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {h.sql.slice(0, 30)}...
                  </div>
                  <div style={{ color: "#8b949e", fontSize: "9px" }}>{h.time}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Main Panel */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>

          {/* Tabs */}
          <div style={{
            display: "flex", gap: "0", borderBottom: "1px solid #30363d",
            background: "#161b22", padding: "0 16px", flexShrink: 0,
          }}>
            {[
              { id: "query", icon: "conn", label: "SQL Editor" },
              { id: "schema", icon: "schema", label: "Schema" },
              { id: "ai", icon: "ai", label: "AI Assistant" },
            ].map(({ id, icon, label }) => (
              <button
                key={id}
                className={`tab-btn ${tab === id ? "active" : ""}`}
                onClick={() => setTab(id)}
                style={{
                  background: "none", border: "none", color: tab === id ? "#58a6ff" : "#8b949e",
                  padding: "10px 16px", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px",
                  cursor: "pointer",
                }}
              >
                <Icon name={icon} size={13} /> {label}
                {id === "ai" && <span style={{ background: "#238636", color: "#fff", fontSize: "8px", padding: "1px 5px", borderRadius: "10px", marginLeft: "2px" }}>AI</span>}
              </button>
            ))}
          </div>

          {/* Query Editor Tab */}
          {tab === "query" && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              {/* Editor */}
              <div style={{ padding: "12px 16px", background: "#0d1117", flexShrink: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                  <span style={{ color: "#8b949e", fontSize: "11px" }}>SQL EDITOR</span>
                  <div style={{ flex: 1 }} />
                  <button className="btn" onClick={runQuery} style={{
                    background: "#238636", border: "1px solid #2ea043",
                    borderRadius: "6px", padding: "6px 14px", color: "#fff",
                    display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", fontFamily: "inherit",
                  }}>
                    <Icon name="play" size={11} /> Run Query
                  </button>
                  <button className="btn" onClick={() => setSql("")} style={{
                    background: "#21262d", border: "1px solid #30363d",
                    borderRadius: "6px", padding: "6px 10px", color: "#8b949e",
                    display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", fontFamily: "inherit",
                  }}>
                    <Icon name="clear" size={12} /> Clear
                  </button>
                </div>
                <div style={{ position: "relative" }}>
                  <textarea
                    ref={editorRef}
                    value={sql}
                    onChange={(e) => setSql(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); runQuery(); }
                      if (e.key === "Tab") { e.preventDefault(); const s = e.target.selectionStart; setSql(sql.slice(0, s) + "  " + sql.slice(s)); }
                    }}
                    style={{
                      width: "100%", height: "120px", background: "#0d1117",
                      color: "#e6edf3", border: "1px solid #30363d",
                      borderRadius: "8px", padding: "12px", fontSize: "13px",
                      fontFamily: "inherit", lineHeight: "1.6",
                      outline: "none", transition: "border-color 0.15s",
                    }}
                    onFocus={(e) => e.target.style.borderColor = "#58a6ff"}
                    onBlur={(e) => e.target.style.borderColor = "#30363d"}
                    placeholder="Write your SQL here... (Ctrl+Enter to run)"
                    spellCheck={false}
                  />
                  <div style={{ position: "absolute", bottom: "8px", right: "10px", color: "#484f58", fontSize: "10px" }}>
                    Ctrl+Enter to run
                  </div>
                </div>

                {/* Quick queries */}
                <div style={{ display: "flex", gap: "6px", marginTop: "8px", flexWrap: "wrap" }}>
                  {[
                    { label: "All Students", q: "SELECT * FROM students;" },
                    { label: "CS Students", q: "SELECT name, gpa FROM students WHERE department = 'Computer Science' ORDER BY gpa DESC;" },
                    { label: "All Courses", q: "SELECT * FROM courses;" },
                    { label: "Show Tables", q: "SHOW TABLES;" },
                    { label: "Enrollments", q: "SELECT * FROM enrollments;" },
                  ].map(({ label, q }) => (
                    <button key={label} className="btn" onClick={() => setSql(q)} style={{
                      background: "#21262d", border: "1px solid #30363d",
                      borderRadius: "20px", padding: "3px 10px", color: "#8b949e",
                      fontSize: "10px", fontFamily: "inherit", cursor: "pointer",
                    }}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Results */}
              <div style={{ flex: 1, overflow: "auto", padding: "0 16px 16px" }}>
                {error && (
                  <div style={{
                    background: "#1a0a0a", border: "1px solid #f85149",
                    borderRadius: "8px", padding: "12px 14px", marginTop: "12px",
                    display: "flex", alignItems: "flex-start", gap: "8px",
                  }}>
                    <Icon name="error" size={16} />
                    <div>
                      <div style={{ color: "#f85149", fontWeight: 600, fontSize: "12px", marginBottom: "2px" }}>Query Error</div>
                      <div style={{ color: "#ffa198", fontSize: "12px" }}>{error}</div>
                    </div>
                  </div>
                )}

                {results && (
                  <div style={{ marginTop: "12px" }}>
                    {/* Status bar */}
                    <div style={{
                      display: "flex", alignItems: "center", gap: "12px",
                      padding: "6px 10px", background: "#161b22",
                      borderRadius: "6px 6px 0 0", border: "1px solid #30363d", borderBottom: "none",
                      fontSize: "11px",
                    }}>
                      <Icon name="check" size={14} />
                      <span style={{ color: "#3fb950" }}>{results.message}</span>
                      {execTime && <span style={{ color: "#8b949e" }}>· {execTime}ms</span>}
                      {results.rows.length > 0 && (
                        <span style={{ color: "#8b949e" }}>· {results.rows.length} rows</span>
                      )}
                      <div style={{ flex: 1 }} />
                      {results.columns.length > 0 && (
                        <button className="btn" style={{
                          background: "none", border: "none", color: "#8b949e", fontSize: "10px",
                          display: "flex", alignItems: "center", gap: "4px", fontFamily: "inherit",
                          cursor: "pointer",
                        }} onClick={() => {
                          const csv = [results.columns, ...results.rows].map((r) => r.join(",")).join("\n");
                          navigator.clipboard.writeText(csv);
                        }}>
                          <Icon name="copy" size={11} /> Copy CSV
                        </button>
                      )}
                    </div>

                    {/* Table */}
                    {results.columns.length > 0 && (
                      <>
                        <div style={{ overflow: "auto", border: "1px solid #30363d", borderRadius: "0 0 6px 6px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ background: "#161b22" }}>
                                <th style={{ padding: "8px 12px", color: "#8b949e", textAlign: "center", borderBottom: "1px solid #30363d", width: "36px", fontSize: "10px" }}>#</th>
                                {results.columns.map((col) => (
                                  <th key={col} style={{
                                    padding: "8px 12px", color: "#58a6ff", textAlign: "left",
                                    borderBottom: "1px solid #30363d", fontWeight: 600,
                                    whiteSpace: "nowrap", borderRight: "1px solid #21262d",
                                  }}>
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {pagedRows.map((row, i) => (
                                <tr key={i} className="result-row" style={{ borderBottom: "1px solid #21262d" }}>
                                  <td style={{ padding: "6px 12px", color: "#484f58", textAlign: "center", fontSize: "10px" }}>
                                    {page * rowsPerPage + i + 1}
                                  </td>
                                  {row.map((cell, j) => (
                                    <td key={j} style={{
                                      padding: "6px 12px", color: "#e6edf3",
                                      borderRight: "1px solid #21262d",
                                      maxWidth: "200px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                    }}>
                                      {typeof cell === "number"
                                        ? <span style={{ color: "#79c0ff" }}>{cell}</span>
                                        : cell === null
                                        ? <span style={{ color: "#484f58", fontStyle: "italic" }}>NULL</span>
                                        : cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {/* Pagination */}
                        {totalPages > 1 && (
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 0", justifyContent: "center" }}>
                            <button className="btn" disabled={page === 0} onClick={() => setPage(p => p - 1)} style={{
                              background: "#21262d", border: "1px solid #30363d", borderRadius: "4px",
                              padding: "4px 10px", color: page === 0 ? "#484f58" : "#c9d1d9",
                              fontFamily: "inherit", fontSize: "11px", cursor: page === 0 ? "default" : "pointer",
                            }}>← Prev</button>
                            <span style={{ color: "#8b949e", fontSize: "11px" }}>Page {page + 1} / {totalPages}</span>
                            <button className="btn" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)} style={{
                              background: "#21262d", border: "1px solid #30363d", borderRadius: "4px",
                              padding: "4px 10px", color: page >= totalPages - 1 ? "#484f58" : "#c9d1d9",
                              fontFamily: "inherit", fontSize: "11px", cursor: page >= totalPages - 1 ? "default" : "pointer",
                            }}>Next →</button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {!results && !error && (
                  <div style={{ textAlign: "center", padding: "48px 0", color: "#484f58" }}>
                    <Icon name="db" size={32} />
                    <div style={{ marginTop: "12px", fontSize: "13px" }}>Run a query to see results</div>
                    <div style={{ marginTop: "4px", fontSize: "11px" }}>Press Ctrl+Enter or click Run Query</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Schema Tab */}
          {tab === "schema" && (
            <div style={{ flex: 1, overflow: "auto", padding: "16px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "12px" }}>
                {Object.entries(db).map(([tname, tdata]) => (
                  <div key={tname} style={{
                    background: "#161b22", border: "1px solid #30363d",
                    borderRadius: "10px", overflow: "hidden",
                  }}>
                    <div style={{
                      background: "#1c2128", padding: "10px 14px",
                      display: "flex", alignItems: "center", gap: "8px",
                      borderBottom: "1px solid #30363d",
                    }}>
                      <Icon name="table" size={14} />
                      <span style={{ fontWeight: 600, color: "#58a6ff" }}>{tname}</span>
                      <span style={{ marginLeft: "auto", color: "#8b949e", fontSize: "10px" }}>
                        {tdata.rows.length} rows · {tdata.columns.length} cols
                      </span>
                    </div>
                    <div style={{ padding: "8px 14px" }}>
                      {tdata.columns.map((col, i) => (
                        <div key={col} style={{
                          display: "flex", alignItems: "center", gap: "8px",
                          padding: "4px 0", borderBottom: i < tdata.columns.length - 1 ? "1px solid #21262d" : "none",
                        }}>
                          {i === 0
                            ? <span style={{ color: "#f0883e", fontSize: "9px" }}>🔑</span>
                            : <span style={{ color: "#388bfd", fontSize: "9px" }}>◆</span>}
                          <span style={{ color: "#e6edf3", fontSize: "12px" }}>{col}</span>
                          <span style={{ marginLeft: "auto", color: "#8b949e", fontSize: "10px", fontStyle: "italic" }}>
                            {i === 0 ? "PK · INT" : typeof tdata.rows[0]?.[i] === "number" ? "INT" : "VARCHAR"}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div style={{ padding: "6px 14px 10px", display: "flex", gap: "6px" }}>
                      <button className="btn" onClick={() => insertSQL(`SELECT * FROM ${tname};`)} style={{
                        background: "#21262d", border: "1px solid #30363d", borderRadius: "4px",
                        padding: "4px 8px", color: "#8b949e", fontSize: "10px", fontFamily: "inherit",
                        cursor: "pointer",
                      }}>
                        SELECT *
                      </button>
                      <button className="btn" onClick={() => insertSQL(`DESCRIBE ${tname};`)} style={{
                        background: "#21262d", border: "1px solid #30363d", borderRadius: "4px",
                        padding: "4px 8px", color: "#8b949e", fontSize: "10px", fontFamily: "inherit",
                        cursor: "pointer",
                      }}>
                        DESCRIBE
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AI Tab */}
          {tab === "ai" && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div style={{ flex: 1, overflow: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
                {aiMessages.map((msg, i) => (
                  <div key={i} className="ai-msg" style={{
                    display: "flex", gap: "10px",
                    flexDirection: msg.role === "user" ? "row-reverse" : "row",
                    alignItems: "flex-start",
                  }}>
                    <div style={{
                      width: "28px", height: "28px", borderRadius: "50%", flexShrink: 0,
                      background: msg.role === "user" ? "#1f3045" : "#238636",
                      border: `1px solid ${msg.role === "user" ? "#388bfd" : "#2ea043"}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "11px", color: "#fff",
                    }}>
                      {msg.role === "user" ? "U" : "AI"}
                    </div>
                    <div style={{
                      maxWidth: "75%",
                      background: msg.role === "user" ? "#1f3045" : "#161b22",
                      border: `1px solid ${msg.role === "user" ? "#1d3a5e" : "#30363d"}`,
                      borderRadius: msg.role === "user" ? "12px 2px 12px 12px" : "2px 12px 12px 12px",
                      padding: "10px 14px",
                    }}>
                      <div style={{
                        color: "#e6edf3", fontSize: "12px", lineHeight: "1.7",
                        whiteSpace: "pre-wrap",
                      }}>
                        {msg.text.split(/(`{1,3}[^`]*`{1,3})/g).map((part, pi) =>
                          part.startsWith("`") ? (
                            <code key={pi} style={{
                              background: "#0d1117", color: "#79c0ff",
                              padding: "1px 5px", borderRadius: "3px", fontSize: "11px",
                            }}>{part.replace(/`/g, "")}</code>
                          ) : part
                        )}
                      </div>
                      {/* Extract SQL from code blocks */}
                      {msg.role === "assistant" && msg.text.includes("```sql") && (
                        <button className="btn" style={{
                          background: "#238636", border: "1px solid #2ea043",
                          borderRadius: "4px", padding: "4px 10px", color: "#fff",
                          fontSize: "10px", fontFamily: "inherit", marginTop: "8px", cursor: "pointer",
                        }} onClick={() => {
                          const m = msg.text.match(/```sql\n?([\s\S]+?)```/);
                          if (m) insertSQL(m[1].trim());
                        }}>
                          ↗ Send to Editor
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {aiLoading && (
                  <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                    <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#238636", border: "1px solid #2ea043", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", color: "#fff" }}>AI</div>
                    <div style={{ background: "#161b22", border: "1px solid #30363d", borderRadius: "2px 12px 12px 12px", padding: "12px 16px" }}>
                      <div style={{ display: "flex", gap: "4px" }}>
                        {[0, 1, 2].map((i) => (
                          <div key={i} style={{
                            width: "6px", height: "6px", borderRadius: "50%", background: "#58a6ff",
                            animation: `pulse 1.2s ${i * 0.2}s infinite`,
                          }} />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                <div ref={aiEndRef} />
              </div>

              {/* AI Input */}
              <div style={{ padding: "12px 16px", borderTop: "1px solid #30363d", background: "#161b22", flexShrink: 0 }}>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendAI()}
                    placeholder="Ask me to write a query, explain SQL, optimize statements..."
                    style={{
                      flex: 1, background: "#0d1117", border: "1px solid #30363d",
                      borderRadius: "8px", padding: "10px 14px", color: "#e6edf3",
                      fontSize: "12px", fontFamily: "inherit", outline: "none",
                    }}
                    onFocus={(e) => e.target.style.borderColor = "#58a6ff"}
                    onBlur={(e) => e.target.style.borderColor = "#30363d"}
                  />
                  <button className="btn" onClick={sendAI} disabled={aiLoading} style={{
                    background: aiLoading ? "#21262d" : "#238636",
                    border: "1px solid #2ea043", borderRadius: "8px",
                    padding: "10px 14px", color: "#fff", cursor: aiLoading ? "default" : "pointer",
                    display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", fontFamily: "inherit",
                  }}>
                    <Icon name="send" size={14} />
                  </button>
                </div>
                <div style={{ color: "#484f58", fontSize: "10px", marginTop: "6px" }}>
                  Press Enter to send · Powered by Claude AI
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
