(function () {
    const CONFIG = {
        dbPath: "/storage/emulated/0/Sakher2027/2027/costoms.db",
        countriesPath: "/storage/emulated/0/Sakher2027/2027/countries.txt",
        saveDir: "/storage/emulated/0/Sakher2027/2027/تقارير نتايج البحث",
        fontPath: "/storage/emulated/0/Bas/Fonts/Amiri-1.001/Amiri-1.001/Amiri-Regular.ttf",
        chunkSize: 250
    };

    const EXPORT_COLUMNS_18 = [
        "المركز", "رقم البيان", "تاريخ البيان", "وصف البضاعه",
        "الماركة", "سعر الطن", "سعر الوحدة السعرية", "سعر الطرد", "القيمة بالاجنبي",
        "العملة", "المنشأ", "عدد الوحدات السعرية",
        "الباركود", "ر.ص", "البند التعريفي",
        "الوزن الصافي", "عدد الطرد", "الفئة", "المستورد", "المصفي"
    ];

    const DISPLAY_COLUMNS = [
        "المركز", "رقم البيان", "تاريخ البيان", "وصف البضاعه",
        "الماركة", "سعر الطن", "سعر الوحدة السعرية", "سعر الطرد", "القيمة بالاجنبي",
        "العملة", "المنشأ", "عدد الوحدات السعرية",
        "الباركود", "ر.ص", "البند التعريفي",
        "الوزن الصافي", "عدد الطرد", "الفئة", "المستورد", "المصفي", "المخلص"
    ];

    const INVALID_SET = new Set(["", "-", "None", "none", "nan", "NaN", "NULL", "null"]);

    function normalizeArabicText(text, removeSpaces = false) {
        if (!text || typeof text !== "string") return "";
        let s = String(text)
            .replace(/[إأآ]/g, "ا")
            .replace(/ة/g, "ه")
            .replace(/ى/g, "ي")
            .replace(/[\u064B-\u065F\u0670]/g, "");
        if (removeSpaces) {
            s = s.replace(/[-/\\:;|،؛]/g, "").replace(/\s+/g, "");
        } else {
            s = s.replace(/[-/\\:;|،؛]/g, " ").replace(/\s+/g, " ").trim();
        }
        return s.toLowerCase();
    }

    function parseNumber(rawVal) {
        if (rawVal === null || rawVal === undefined) return null;
        const s = String(rawVal).replace(/,/g, "").replace(/٬/g, "").trim();
        if (!s || INVALID_SET.has(s)) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
    }

    function isEmptyOrZeroPackages(rawVal) {
        if (rawVal === null || rawVal === undefined) return true;
        const s = String(rawVal).replace(/,/g, "").replace(/٬/g, "").trim();
        if (!s || INVALID_SET.has(s)) return true;
        const num = parseNumber(s);
        return num !== null && num === 0;
    }

    function formatTwoDecimals(num) {
        return Number(num).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function processRowData(rowDict) {
        const processed = { ...rowDict };
        const rawPkg = processed["عدد الطرد"];
        if (isEmptyOrZeroPackages(rawPkg)) {
            const lastPkg = processed[" الطرود"];
            if (lastPkg !== null && lastPkg !== undefined && !INVALID_SET.has(String(lastPkg).trim())) {
                processed["عدد الطرد"] = lastPkg;
            }
        }

        const val = parseNumber(processed["القيمة بالاجنبي"]);
        const units = parseNumber(processed["عدد الوحدات السعرية"]);
        if (val !== null && units !== null && units !== 0) {
            processed["سعر الوحدة السعرية"] = formatTwoDecimals(Math.round((val / units) * 100) / 100);
        } else {
            processed["سعر الوحدة السعرية"] = "-";
        }

        const packages = parseNumber(processed["عدد الطرد"]);
        if (val !== null && packages !== null && packages !== 0) {
            processed["سعر الطرد"] = formatTwoDecimals(Math.round((val / packages) * 100) / 100);
        } else {
            processed["سعر الطرد"] = "-";
        }

        return processed;
    }

    function cleanStr(val) {
        if (val === null || val === undefined) return "";
        const s = String(val).trim();
        return INVALID_SET.has(s) ? "" : s;
    }

    let dbConn = null;
    let cachedTableName = null;
    let cachedColumnsSet = null;

    async function getDbConnection() {
        if (dbConn) return dbConn;
        const capSQLite = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorSQLite;
        if (!capSQLite) {
            throw new Error("CapacitorSQLite غير متاح في بيئة التشغيل الحالية");
        }
        await capSQLite.createConnection({
            database: CONFIG.dbPath,
            version: 1,
            encrypted: false,
            mode: "no-encryption",
            readonly: false
        });
        dbConn = capSQLite;
        await dbConn.open({ database: CONFIG.dbPath, readonly: false });
        return dbConn;
    }

    async function querySql(sql, params = []) {
        const sqlite = await getDbConnection();
        const res = await sqlite.query({
            database: CONFIG.dbPath,
            statement: sql,
            values: params,
            readonly: false
        });
        return res.values || [];
    }

    async function executeSql(sql, params = []) {
        const sqlite = await getDbConnection();
        return await sqlite.run({
            database: CONFIG.dbPath,
            statement: sql,
            values: params,
            readonly: false
        });
    }

    async function getTableName() {
        if (cachedTableName) return cachedTableName;
        const rows = await querySql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name != 'sqlite_sequence';"
        );
        const tables = rows.map(r => r.name);
        cachedTableName = tables.includes("users") ? "users" : (tables[0] || "users");
        return cachedTableName;
    }

    async function getExistingColumns() {
        if (cachedColumnsSet) return cachedColumnsSet;
        const table = await getTableName();
        const info = await querySql(`PRAGMA table_info(${table})`);
        cachedColumnsSet = new Set(info.map(r => r.name));
        return cachedColumnsSet;
    }

    async function ensureDatabaseIndexes() {
        const table = await getTableName();
        const indexQueries = [
            `CREATE INDEX IF NOT EXISTS idx_statement_date ON ${table}("تاريخ البيان");`,
            `CREATE INDEX IF NOT EXISTS idx_statement_no ON ${table}("رقم البيان");`,
            `CREATE INDEX IF NOT EXISTS idx_barcode ON ${table}("الباركود");`,
            `CREATE INDEX IF NOT EXISTS idx_tariff ON ${table}("البند التعريفي");`,
            `CREATE INDEX IF NOT EXISTS idx_importer ON ${table}("المستورد");`,
            `CREATE INDEX IF NOT EXISTS idx_origin ON ${table}("المنشأ");`,
            `CREATE INDEX IF NOT EXISTS idx_center ON ${table}("المركز");`
        ];
        for (const q of indexQueries) {
            try { await executeSql(q); } catch (_) {}
        }
    }

    async function getRsColumnName() {
        const cols = await getExistingColumns();
        for (const cand of ["ر.ض.للمستورد", "رقم ضريبة المستورد", "الرقم الضريبي", "ر.ض", "ر.ص"]) {
            if (cols.has(cand)) return cand;
        }
        return "ر.ض.للمستورد";
    }

    async function buildConditions(criteria = {}) {
        const conditions = [];
        const params = [];

        if (criteria.barcode) {
            const valStr = String(criteria.barcode).trim();
            if (/^\d{13}$/.test(valStr)) {
                conditions.push('"الباركود" = ?');
                params.push(valStr);
            } else {
                conditions.push('"الباركود" LIKE ?');
                params.push(`%${valStr}%`);
            }
        }

        if (criteria.statement_no) {
            const valStmt = String(criteria.statement_no).trim();
            const digitsOnly = valStmt.replace(/\D+/g, "");
            if (digitsOnly) {
                conditions.push('("رقم البيان" = ? OR "رقم البيان" = ? OR "رقم البيان" = ?)');
                params.push(digitsOnly, "C" + digitsOnly, "c" + digitsOnly);
            } else {
                conditions.push('"رقم البيان" = ?');
                params.push(valStmt);
            }
        }

        if (criteria.brand) {
            conditions.push('"الماركة" LIKE ?');
            params.push(`%${criteria.brand}%`);
        }

        if (criteria.tariff) {
            conditions.push('"البند التعريفي" LIKE ?');
            params.push(`${criteria.tariff}%`);
        }

        if (criteria.statement_year) {
            conditions.push(`
                (CASE WHEN typeof("تاريخ البيان") = 'integer'
                 THEN strftime('%Y', "تاريخ البيان", 'unixepoch')
                 ELSE strftime('%Y', REPLACE("تاريخ البيان", '/', '-'))
                 END) = ?
            `);
            params.push(String(criteria.statement_year).trim());
        }

        if (criteria.description) {
            const rawDesc = String(criteria.description);
            let termsStr = rawDesc, matchMode = "AND", exclusionStr = "";
            if (rawDesc.includes("|||")) {
                const parts = rawDesc.split("|||");
                termsStr = parts[0] || "";
                matchMode = parts[1] || "AND";
                exclusionStr = parts[2] || "";
            }
            const terms = termsStr.split(",").map(t => normalizeArabicText(t)).filter(Boolean);
            if (terms.length > 0) {
                const termConds = terms.map(() => '"وصف البضاعه" LIKE ?');
                terms.forEach(term => params.push(`%${term}%`));
                conditions.push("(" + termConds.join(matchMode === "OR" ? " OR " : " AND ") + ")");
            }
            const exclusions = exclusionStr.split(",").map(e => normalizeArabicText(e)).filter(Boolean);
            exclusions.forEach(exc => {
                conditions.push('"وصف البضاعه" NOT LIKE ?');
                params.push(`%${exc}%`);
            });
        }

        if (criteria.from_date) {
            conditions.push(`
                (CASE WHEN typeof("تاريخ البيان") = 'integer'
                 THEN strftime('%Y-%m-%d', "تاريخ البيان", 'unixepoch')
                 ELSE REPLACE("تاريخ البيان", '/', '-') END) >= ?
            `);
            params.push(criteria.from_date);
        }

        if (criteria.to_date) {
            conditions.push(`
                (CASE WHEN typeof("تاريخ البيان") = 'integer'
                 THEN strftime('%Y-%m-%d', "تاريخ البيان", 'unixepoch')
                 ELSE REPLACE("تاريخ البيان", '/', '-') END) <= ?
            `);
            params.push(criteria.to_date);
        }

        if (criteria.chapter) {
            const chapList = Array.isArray(criteria.chapter)
                ? criteria.chapter.filter(Boolean)
                : String(criteria.chapter).split(",").map(c => c.trim()).filter(Boolean);
            if (chapList.length > 0) {
                conditions.push("(" + chapList.map(() => '"البند التعريفي" LIKE ?').join(" OR ") + ")");
                chapList.forEach(ch => params.push(`${ch}%`));
            }
        }

        if (criteria.rs_importer) {
            const rsCol = await getRsColumnName();
            const list = Array.isArray(criteria.rs_importer)
                ? criteria.rs_importer.map(v => String(v).trim()).filter(Boolean)
                : [String(criteria.rs_importer).trim()].filter(Boolean);
            if (list.length > 0) {
                conditions.push(`TRIM("${rsCol}") IN (${list.map(() => "?").join(",")})`);
                params.push(...list);
            }
        }

        if (criteria.importer) {
            conditions.push('"المستورد" LIKE ?');
            params.push(`%${criteria.importer}%`);
        }

        if (criteria.appraiser) {
            conditions.push('"المصفي" LIKE ?');
            params.push(`%${criteria.appraiser}%`);
        }

        if (criteria.origin) {
            const list = Array.isArray(criteria.origin)
                ? criteria.origin.map(v => String(v).trim().toUpperCase()).filter(Boolean)
                : [String(criteria.origin).trim().toUpperCase()].filter(Boolean);
            if (list.length > 0) {
                conditions.push(`UPPER(TRIM("المنشأ")) IN (${list.map(() => "?").join(",")})`);
                params.push(...list);
            }
        }

        if (criteria.center) {
            conditions.push('TRIM("المركز") = TRIM(?)');
            params.push(criteria.center);
        }

        return { conditions, params };
    }

    async function fetchRowsInChunks(selectSqlParts, criteria = {}, orderBy = ' ORDER BY "تاريخ البيان" DESC', maxTotal = null) {
        const table = await getTableName();
        const { conditions, params } = await buildConditions(criteria);
        const whereClause = " WHERE 1=1" + (conditions.length ? " AND " + conditions.join(" AND ") : "");
        const allRows = [];
        let offset = 0;

        while (true) {
            const remaining = maxTotal ? Math.max(0, maxTotal - allRows.length) : CONFIG.chunkSize;
            if (maxTotal !== null && remaining === 0) break;
            const batchLimit = Math.min(CONFIG.chunkSize, remaining);
            const sql = `SELECT ${selectSqlParts.join(", ")} FROM ${table}${whereClause}${orderBy} LIMIT ? OFFSET ?`;
            const chunk = await querySql(sql, [...params, batchLimit, offset]);
            if (!chunk || chunk.length === 0) break;
            allRows.push(...chunk);
            if (chunk.length < batchLimit) break;
            offset += chunk.length;
        }
        return allRows;
    }

    async function buildFullSelectParts() {
        const existingCols = await getExistingColumns();
        const colExpr = (name, fallback = "NULL") =>
            existingCols.has(name) ? `"${name}"` : `${fallback} AS "${name}"`;

        return [
            colExpr("المخلص"), colExpr("المصفي"), colExpr("المستورد"),
            colExpr("الوزن الصافي"), colExpr("عدد الطرد"), colExpr(" الطرود"),
            colExpr("الفئة"), colExpr("البند التعريفي"), colExpr("ر.ص"),
            colExpr("الباركود"), colExpr("الوحدات الاضافية"), colExpr("عدد الوحدات السعرية"),
            colExpr("المنشأ"), colExpr("العملة"), colExpr("القيمة بالاجنبي"),
            colExpr("سعر الطن"), colExpr("الماركة"), colExpr("وصف البضاعه"),
            `COALESCE(CASE WHEN typeof("تاريخ البيان") = 'integer'
             THEN strftime('%Y-%m-%d', "تاريخ البيان", 'unixepoch')
             ELSE REPLACE("تاريخ البيان", '/', '-') END, '') AS "تاريخ البيان"`,
            colExpr("رقم البيان"), colExpr("المركز"), colExpr("id")
        ];
    }

    async function handleSearch(criteria) {
        await ensureDatabaseIndexes();
        const table = await getTableName();
        const { conditions, params } = await buildConditions(criteria);
        const pageSize = 50;

        const countRows = await querySql(
            `SELECT COUNT(*) AS cnt FROM ${table} WHERE 1=1` + (conditions.length ? " AND " + conditions.join(" AND ") : ""),
            params
        );
        const totalRecords = Number(countRows[0]?.cnt || 0);
        const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
        const page = Math.max(1, Math.min(parseInt(criteria.page || 1, 10), totalPages));
        const offset = (page - 1) * pageSize;

        const selectParts = await buildFullSelectParts();
        const sql = `SELECT ${selectParts.join(", ")} FROM ${table} WHERE 1=1` +
            (conditions.length ? " AND " + conditions.join(" AND ") : "") +
            ' ORDER BY "تاريخ البيان" DESC LIMIT ? OFFSET ?';
        const rows = await querySql(sql, [...params, pageSize, offset]);

        return {
            results: rows.map(processRowData),
            total_records: totalRecords,
            total_pages: totalPages,
            current_page: page,
            columns: DISPLAY_COLUMNS
        };
    }

    async function computeStatistics(criteria) {
        const existingCols = await getExistingColumns();
        const statsCols = [
            "رقم البيان", "سعر الطن", "الوزن الصافي", "القيمة بالاجنبي",
            "العملة", "وصف البضاعه", "الماركة", "المركز", "المنشأ", "المستورد"
        ];
        const selectParts = statsCols.map(c => existingCols.has(c) ? `"${c}"` : `NULL AS "${c}"`);
        const rows = await fetchRowsInChunks(selectParts, criteria, "");
        const totalRecords = rows.length;

        const uniqueStatements = new Set();
        const tonPrices = [];
        let totalNetWeight = 0.0;
        let validWeightCount = 0;

        const currencyStats = new Map();
        const descCounter = new Map();
        const brandCounter = new Map();
        const centerCounter = new Map();
        const originCounter = new Map();
        const importerCounter = new Map();

        const incMap = (mp, key) => {
            if (!key) return;
            mp.set(key, (mp.get(key) || 0) + 1);
        };

        for (const r of rows) {
            const stmtNo = cleanStr(r["رقم البيان"]);
            if (stmtNo) uniqueStatements.add(stmtNo);

            const tonVal = parseNumber(r["سعر الطن"]);
            if (tonVal !== null && tonVal > 0) tonPrices.push(tonVal);

            let weightVal = parseNumber(r["الوزن الصافي"]);
            if (weightVal !== null && weightVal > 0) {
                totalNetWeight += weightVal;
                validWeightCount += 1;
            } else {
                weightVal = 0.0;
            }

            let foreignVal = parseNumber(r["القيمة بالاجنبي"]);
            if (foreignVal === null || foreignVal < 0) foreignVal = 0.0;

            const currStr = cleanStr(r["العملة"]).toUpperCase() || "غير محدد";
            const cInfo = currencyStats.get(currStr) || { count: 0, total_value: 0.0, total_weight: 0.0 };
            cInfo.count += 1;
            cInfo.total_value += foreignVal;
            cInfo.total_weight += weightVal;
            currencyStats.set(currStr, cInfo);

            incMap(descCounter, cleanStr(r["وصف البضاعه"]));
            incMap(brandCounter, cleanStr(r["الماركة"]));
            incMap(centerCounter, cleanStr(r["المركز"]));
            incMap(originCounter, cleanStr(r["المنشأ"]).toUpperCase());
            incMap(importerCounter, cleanStr(r["المستورد"]));
        }

        let avgTon = 0, medianTon = 0, minTon = 0, maxTon = 0;
        if (tonPrices.length > 0) {
            const sorted = [...tonPrices].sort((a, b) => a - b);
            avgTon = Math.round((tonPrices.reduce((a, b) => a + b, 0) / tonPrices.length) * 100) / 100;
            const mid = Math.floor(sorted.length / 2);
            const med = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
            medianTon = Math.round(med * 100) / 100;
            minTon = Math.round(sorted[0] * 100) / 100;
            maxTon = Math.round(sorted[sorted.length - 1] * 100) / 100;
        }

        const buildTop = (mp, limit = 8) =>
            Array.from(mp.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, limit)
                .map(([value, count]) => ({
                    value,
                    count,
                    pct: totalRecords ? Math.round((count / totalRecords) * 1000) / 10 : 0.0
                }));

        const currencyBreakdown = Array.from(currencyStats.entries())
            .sort((a, b) => (b[1].total_value - a[1].total_value) || (b[1].count - a[1].count))
            .map(([currency, info]) => ({
                currency,
                count: info.count,
                pct: totalRecords ? Math.round((info.count / totalRecords) * 1000) / 10 : 0.0,
                total_value: Math.round(info.total_value * 100) / 100,
                total_weight: Math.round(info.total_weight * 100) / 100
            }));

        return {
            total_records: totalRecords,
            unique_statements: uniqueStatements.size,
            valid_ton_count: tonPrices.length,
            avg_ton_price: avgTon,
            median_ton_price: medianTon,
            min_ton_price: minTon,
            max_ton_price: maxTon,
            total_net_weight: Math.round(totalNetWeight * 100) / 100,
            valid_weight_count: validWeightCount,
            currency_breakdown: currencyBreakdown,
            top_descriptions: buildTop(descCounter, 8),
            top_brands: buildTop(brandCounter, 8),
            top_centers: buildTop(centerCounter, 8),
            top_origins: buildTop(originCounter, 8),
            top_importers: buildTop(importerCounter, 8)
        };
    }

    async function getUniqueColumnValues(columnName, queryText = "") {
        const table = await getTableName();
        const sql = queryText
            ? `SELECT DISTINCT "${columnName}" AS val FROM ${table} WHERE "${columnName}" IS NOT NULL AND TRIM("${columnName}") != '' AND "${columnName}" LIKE ? ORDER BY "${columnName}" ASC LIMIT 100`
            : `SELECT DISTINCT "${columnName}" AS val FROM ${table} WHERE "${columnName}" IS NOT NULL AND TRIM("${columnName}") != '' ORDER BY "${columnName}" ASC LIMIT 100`;
        const rows = await querySql(sql, queryText ? [`%${queryText}%`] : []);
        return rows.map(r => String(r.val || "").trim()).filter(Boolean);
    }

    async function saveBytesToDevice(targetDir, fileName, base64Data) {
        const fsPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
        if (!fsPlugin) {
            throw new Error("Capacitor Filesystem غير متاح");
        }
        const cleanDir = (targetDir || CONFIG.saveDir).replace(/^\/+/, "");
        const fullPath = `${cleanDir}/${fileName}`;
        await fsPlugin.mkdir({ path: cleanDir, recursive: true }).catch(() => {});
        await fsPlugin.writeFile({
            path: fullPath,
            data: base64Data,
            recursive: true
        });
        return `${targetDir || CONFIG.saveDir}/${fileName}`;
    }

    async function exportExcelWorkbook(wb, targetDir, fileName) {
        const XLSX = window.XLSX;
        if (!XLSX) throw new Error("مكتبة XLSX غير محملة");
        const wbout = XLSX.write(wb, { bookType: "xlsx", type: "base64" });
        const savedPath = await saveBytesToDevice(targetDir, fileName, wbout);
        return `تم حفظ ملف Excel بنجاح في: ${savedPath}`;
    }

    function buildExcelSheetFromRows(XLSX, rows, columns) {
        const headerStyle = {
            font: { name: "Arial", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
            fill: { fgColor: { rgb: "202124" } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true }
        };
        const rowStyleEven = {
            font: { name: "Arial", sz: 10, color: { rgb: "1F2937" } },
            fill: { fgColor: { rgb: "FFFFFF" } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true }
        };
        const rowStyleOdd = {
            font: { name: "Arial", sz: 10, color: { rgb: "1F2937" } },
            fill: { fgColor: { rgb: "F6F7F8" } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true }
        };

        const aoa = [
            columns.map(c => ({ v: c, s: headerStyle }))
        ];

        rows.forEach((rawRow, idx) => {
            const pRow = processRowData(rawRow);
            const st = idx % 2 === 0 ? rowStyleEven : rowStyleOdd;
            aoa.push(columns.map(col => {
                const v = pRow[col];
                const str = (v === null || v === undefined || String(v).trim() === "" || ["none", "null"].includes(String(v).trim().toLowerCase()))
                    ? "-"
                    : String(v).trim();
                return { v: str, s: st };
            }));
        });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = columns.map(c => ({ wch: Math.min(Math.max(String(c).length + 6, 14), 45) }));
        return ws;
    }

    async function generateExcelReport(criteria, targetDir, fileName) {
        const XLSX = window.XLSX;
        const selectParts = await buildFullSelectParts();
        const results = await fetchRowsInChunks(selectParts, criteria);
        if (!results.length) throw new Error("لا توجد نتائج لتصديرها");

        const finalName = fileName.toLowerCase().endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
        const wb = XLSX.utils.book_new();
        wb.Workbook = { Views: [{ RTL: true }] };
        const ws = buildExcelSheetFromRows(XLSX, results, EXPORT_COLUMNS_18);
        XLSX.utils.book_append_sheet(wb, ws, "بيانات الجمارك");
        return await exportExcelWorkbook(wb, targetDir || CONFIG.saveDir, finalName);
    }

    async function generatePivotExcelReport(criteria, pivotTables, targetDir, fileName) {
        const XLSX = window.XLSX;
        const selectParts = await buildFullSelectParts();
        const results = await fetchRowsInChunks(selectParts, criteria);
        if (!results.length) throw new Error("لا توجد نتائج مطابقة لتصديرها");

        const finalName = fileName.toLowerCase().endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
        const wb = XLSX.utils.book_new();
        wb.Workbook = { Views: [{ RTL: true }] };

        pivotTables.forEach((tbl, i) => {
            const cols = tbl.columns || [];
            if (!cols.length) return;
            const sortedRows = [...results].map(processRowData).sort((a, b) => {
                for (const c of cols) {
                    const av = String(a[c] || "").trim().toLowerCase();
                    const bv = String(b[c] || "").trim().toLowerCase();
                    if (av < bv) return -1;
                    if (av > bv) return 1;
                }
                return 0;
            });
            const ws = buildExcelSheetFromRows(XLSX, sortedRows, cols);
            const sheetTitle = String(tbl.name || `جدول ${i + 1}`).slice(0, 30);
            XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
        });

        return await exportExcelWorkbook(wb, targetDir || CONFIG.saveDir, finalName);
    }

    async function generateStatsExcelReport(statsData, targetDir, fileName) {
        const XLSX = window.XLSX;
        const finalName = (fileName || `stats_summary_${Date.now()}.xlsx`).toLowerCase().endsWith(".xlsx")
            ? (fileName || `stats_summary_${Date.now()}.xlsx`)
            : `${fileName}.xlsx`;

        const wb = XLSX.utils.book_new();
        wb.Workbook = { Views: [{ RTL: true }] };

        const summaryAoa = [
            ["المؤشر الإحصائي", "القيمة", "ملاحظات"],
            ["إجمالي السجلات المطابقة", statsData.total_records, "كافة السجلات المطابقة للفلاتر"],
            ["عدد البيانات الجمركية الفريدة", statsData.unique_statements, "حسب رقم البيان"],
            ["إجمالي الوزن الصافي", statsData.total_net_weight, `من ${statsData.valid_weight_count} سجل صالح`],
            ["متوسط سعر الطن", statsData.avg_ton_price, `من ${statsData.valid_ton_count} سجل سعري`],
            ["وسيط سعر الطن", statsData.median_ton_price, "القيمة الوسطى لأسعار الطن"],
            ["أدنى سعر طن", statsData.min_ton_price, "الحد الأدنى"],
            ["أعلى سعر طن", statsData.max_ton_price, "الحد الأقصى"],
            [],
            ["العملة", "إجمالي القيمة بالأجنبي", "إجمالي الوزن الصافي", "عدد السجلات (النسبة %)"],
            ...(statsData.currency_breakdown || []).map(c => [
                c.currency, c.total_value, c.total_weight, `${c.count} (${c.pct}%)`
            ])
        ];
        const ws1 = XLSX.utils.aoa_to_sheet(summaryAoa);
        XLSX.utils.book_append_sheet(wb, ws1, "الملخص الإحصائي");
        return await exportExcelWorkbook(wb, targetDir || CONFIG.saveDir, finalName);
    }

    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (url, init = {}) {
        const urlStr = typeof url === "string" ? url : (url && url.url) || "";
        if (!urlStr.startsWith("/api/")) {
            return originalFetch(url, init);
        }

        const body = init.body ? JSON.parse(init.body) : {};
        const makeJsonResponse = (obj) =>
            new Response(JSON.stringify(obj), {
                status: 200,
                headers: { "Content-Type": "application/json; charset=utf-8" }
            });

        try {
            if (urlStr === "/api/search") {
                return makeJsonResponse(await handleSearch(body));
            }
            if (urlStr === "/api/stats") {
                return makeJsonResponse({ success: true, stats: await computeStatistics(body) });
            }
            if (urlStr === "/api/rs_importers") {
                const rsCol = await getRsColumnName();
                return makeJsonResponse({ success: true, items: await getUniqueColumnValues(rsCol, body.query || "") });
            }
            if (urlStr === "/api/appraisers") {
                return makeJsonResponse({ success: true, items: await getUniqueColumnValues("المصفي", body.query || "") });
            }
            if (urlStr === "/api/centers") {
                return makeJsonResponse({ success: true, items: await getUniqueColumnValues("المركز", body.query || "") });
            }
            if (urlStr === "/api/importers") {
                const q = body.query || "";
                const items = q.length >= 3 ? await getUniqueColumnValues("المستورد", q) : [];
                return makeJsonResponse({ success: true, items });
            }
            if (urlStr === "/api/origins_db") {
                return makeJsonResponse({ success: true, items: await getUniqueColumnValues("المنشأ", body.query || "") });
            }
            if (urlStr === "/api/db_columns") {
                const cols = Array.from(await getExistingColumns());
                return makeJsonResponse({ success: true, columns: cols });
            }
            if (urlStr === "/api/record_details") {
                const table = await getTableName();
                const rows = await querySql(`SELECT * FROM ${table} WHERE id = ?`, [body.id]);
                if (rows.length > 0) {
                    return makeJsonResponse({ success: true, record: processRowData(rows[0]) });
                }
                return makeJsonResponse({ success: false, error: "السجل غير موجود" });
            }
            if (urlStr === "/api/export") {
                if (body.type === "excel") {
                    const msg = await generateExcelReport(body, body.target_dir || CONFIG.saveDir, body.file_name);
                    return makeJsonResponse({ success: true, message: msg });
                }
                if (window.AndroidPdfExporter && typeof window.AndroidPdfExporter.exportPdf === "function") {
                    const selectParts = await buildFullSelectParts();
                    const rows = await fetchRowsInChunks(selectParts, body);
                    const msg = window.AndroidPdfExporter.exportPdf(
                        JSON.stringify(rows.map(processRowData)),
                        JSON.stringify(EXPORT_COLUMNS_18.slice().reverse()),
                        body.target_dir || CONFIG.saveDir,
                        body.file_name,
                        CONFIG.fontPath
                    );
                    return makeJsonResponse({ success: true, message: msg });
                }
                return makeJsonResponse({ success: false, error: "مُصدّر PDF المحلي غير مفعّل" });
            }
            if (urlStr === "/api/pivot_export") {
                if (body.type === "pdf" && window.AndroidPdfExporter && typeof window.AndroidPdfExporter.exportPivotPdf === "function") {
                    const selectParts = await buildFullSelectParts();
                    const rows = await fetchRowsInChunks(selectParts, body);
                    const msg = window.AndroidPdfExporter.exportPivotPdf(
                        JSON.stringify(rows.map(processRowData)),
                        JSON.stringify(body.pivot_tables || []),
                        body.target_dir || CONFIG.saveDir,
                        body.file_name,
                        CONFIG.fontPath
                    );
                    return makeJsonResponse({ success: true, message: msg });
                }
                const msg = await generatePivotExcelReport(body, body.pivot_tables || [], body.target_dir || CONFIG.saveDir, body.file_name);
                return makeJsonResponse({ success: true, message: msg });
            }
            if (urlStr === "/api/export_stats") {
                const stats = await computeStatistics(body);
                if (!stats.total_records) {
                    return makeJsonResponse({ success: false, error: "لا توجد نتائج مطابقة لتصدير إحصائياتها" });
                }
                const msg = await generateStatsExcelReport(stats, body.target_dir || CONFIG.saveDir, body.file_name);
                return makeJsonResponse({ success: true, message: msg });
            }
            if (urlStr === "/api/list_dirs") {
                const fsPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
                const curr = body.path || CONFIG.saveDir;
                const cleanPath = curr.replace(/^\/+/, "");
                let dirs = [];
                if (fsPlugin) {
                    try {
                        const listing = await fsPlugin.readdir({ path: cleanPath });
                        dirs = (listing.files || [])
                            .filter(f => f.type === "directory" && !f.name.startsWith("."))
                            .map(f => ({ name: f.name, path: `${curr.replace(/\/+$/, "")}/${f.name}` }));
                    } catch (_) {}
                }
                const parent = curr.includes("/") && curr !== "/" ? curr.split("/").slice(0, -1).join("/") || "/" : "";
                return makeJsonResponse({ success: true, current_path: curr, parent_path: parent, dirs });
            }

            return makeJsonResponse({ success: false, error: "مسار غير مدعوم" });
        } catch (err) {
            return makeJsonResponse({ success: false, error: err && err.message ? err.message : String(err) });
        }
    };

    window.addEventListener("DOMContentLoaded", () => {
        ensureDatabaseIndexes().catch(() => {});
    });
})();
