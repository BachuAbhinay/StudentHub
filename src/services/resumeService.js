export async function generateResume(fileList, userProfile) {
  const fileDetails = fileList.map(f => `- ${f.fileName} (${f.fileType})`).join("\n");

  const studentName = userProfile?.name || "Student Name";
  const institute = userProfile?.institute || "Institute Name";
  const cgpa = userProfile?.cgpa || "CGPA";
  const github = userProfile?.github || "[GitHub URL Placeholder]";
  const linkedin = userProfile?.linkedin || "[LinkedIn URL Placeholder]";
  const phone = userProfile?.phone || "[Phone Number]";
  const email = userProfile?.email || "[Email]";
  const skills = userProfile?.skills || "";

  const projects = userProfile?.projects || [];
  let projectsText = "";
  if (projects.length > 0) {
    projectsText = "Projects:\n" + projects.map(p => `- ${p.name}: ${p.description}`).join("\n");
  } else if (userProfile?.projectName) {
    // Fallback for single old project format
    projectsText = `Projects:\n- ${userProfile.projectName}: ${userProfile.projectDescription || ""}`;
  }

  const prompt = `You are an expert LaTeX resume generator.
The student's details are:
Name: ${studentName}
Institute: ${institute}
CGPA: ${cgpa}
Phone: ${phone}
Email: ${email}
GitHub: ${github}
LinkedIn: ${linkedin}
${skills ? `Skills: ${skills}` : ""}
${projectsText}

Based on the following uploaded academic certificates and documents, generate a professional LaTeX resume. The resume MUST be fully self-contained — do NOT use any custom .cls file. Use \\documentclass{article} and define ALL custom commands and environments in the preamble.

The output MUST start with exactly this preamble (copy it verbatim), then fill in the body sections:

\\documentclass{article}
\\usepackage[left=0.4in,top=0.4in,right=0.4in,bottom=0.4in]{geometry}
\\usepackage{hyperref}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage{array}
\\hypersetup{colorlinks=true, urlcolor=blue}
\\pagestyle{empty}

% Custom commands
\\newcommand{\\namesection}[1]{\\begin{center}{\\Huge\\scshape #1}\\end{center}}
\\newcommand{\\contactinfo}[1]{\\begin{center}#1\\end{center}\\vspace{-0.5em}}

% Custom section environment
\\newenvironment{rSection}[1]{
  \\vspace{0.5em}
  {\\large\\bfseries\\scshape #1}
  \\vspace{0.3em}
  \\hrule
  \\vspace{0.5em}
  \\begin{list}{}{\\setlength{\\leftmargin}{0em}}
  \\item[]
}{
  \\end{list}
}

\\begin{document}

Fill in the body with these sections in order:
1. Name (use \\namesection{Name})
2. Contact Info (use \\contactinfo{...} with \\href for links, separated by $|$)
3. Summary (use \\begin{rSection}{Summary} ... \\end{rSection})
4. Education (use \\begin{rSection}{Education} with \\textbf for degree, \\hfill for dates, \\\\ for line breaks)
5. Skills (use \\begin{rSection}{SKILLS} with a tabular: @{} >{\\bfseries}l @{\\hspace{6ex}} l columns)
6. Projects (use \\begin{rSection}{PROJECTS} with \\textbf{Project Name -} followed by bullet items using \\begin{itemize}[leftmargin=1.5em] with \\item entries)
7. Achievements (use \\begin{rSection}{Achievements} with \\begin{itemize} and \\item entries)

Extract the Certificates and achievements from these uploaded files:
${fileDetails}

IMPORTANT RULES:
1. Return ONLY the raw LaTeX code. Do NOT wrap it in markdown code fences like \\\`\\\`\\\`latex or \\\`\\\`\\\`.
2. Start directly with \\documentclass{article}.
3. End with \\end{document}.
4. Use placeholders like [Phone Number], [Email] for any missing info so the student can edit them.
5. The output must compile on Overleaf with NO external files — everything must be self-contained.
6. Do NOT use \\documentclass{resume} or any custom .cls file.`;


  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Gemini API key is missing. Check your .env file for VITE_GEMINI_API_KEY.");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    const apiError = data?.error?.message || `API error ${response.status}`;
    throw new Error(`Gemini API error: ${apiError}`);
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini returned an empty response. The content may have been blocked or the model is unavailable.");
  }

  return text;
}
