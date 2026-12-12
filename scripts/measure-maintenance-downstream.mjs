import mysql from "mysql2/promise";

const connection = await mysql.createConnection(process.env.DATABASE_URL);
const [maintenance] = await connection.query(`
  SELECT
    COUNT(*) AS total_issues,
    SUM(status = 'afgerond') AS completed_issues,
    SUM(status IN ('open', 'in_behandeling', 'gepland', 'uitgevoerd')) AS open_or_active_issues,
    SUM(status = 'afgerond' AND resolvedAt IS NOT NULL) AS completed_with_resolved_at,
    SUM(status = 'afgerond' AND executedAt IS NOT NULL) AS completed_with_executed_at,
    SUM(status = 'afgerond' AND completionEvidence IS NOT NULL AND TRIM(completionEvidence) <> '') AS completed_with_evidence
  FROM maintenanceIssues
`);
const [inspections] = await connection.query(`
  SELECT
    COUNT(*) AS total_inspections,
    SUM(totalScore IS NOT NULL) AS inspections_with_score,
    SUM(woningGrade IS NOT NULL AND woningGrade <> '') AS inspections_with_grade
  FROM inspections
`);
const [documents] = await connection.query(`
  SELECT
    COUNT(*) AS total_documents,
    SUM(type = 'foto') AS photo_documents,
    SUM(type = 'foto' AND propertyId IS NOT NULL) AS property_photo_documents
  FROM documents
`);
console.log(JSON.stringify({ maintenance: maintenance[0], inspections: inspections[0], documents: documents[0] }));
await connection.end();
