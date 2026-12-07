
import csv
from datetime import datetime, timezone
from html import escape
from io import BytesIO, StringIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


REPORT_COLUMNS = (
    ("id", "Quotation ID"),
    ("customer_name", "Customer"),
    ("customer_email", "Customer Email"),
    ("origin", "Origin"),
    ("destination", "Destination"),
    ("cargo_type", "Cargo Type"),
    ("service_level", "Service Level"),
    ("route_id", "Recommended Route"),
    ("containers", "Containers"),
    ("total_amount", "Total Amount (USD)"),
    ("admin_status", "Quotation Status"),
    ("created_at", "Created Date"),
)

REPORT_STATUSES = ("Approved", "Rejected", "Pending")

XLSX_MIME_TYPE = (
    "application/vnd.openxmlformats-officedocument."
    "spreadsheetml.sheet"
)


def _number(value, default=0.0):
    """Convert a value to a number safely."""
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError, OverflowError):
        return default


def _money(value):
    """Format a value as USD."""
    try:
        return f"${_number(value):,.2f}"
    except (TypeError, ValueError):
        return "—"


def _spreadsheet_value(value):
    """
    Prevent spreadsheet formula injection when exporting text.
    """
    if isinstance(value, str) and value.startswith(
        ("=", "+", "-", "@", "\t", "\r")
    ):
        return "'" + value
    return value


def _status_totals(rows):
    """Calculate quotation count and amount for each status."""
    totals = {
        status: {"count": 0, "amount": 0.0}
        for status in REPORT_STATUSES
    }

    for row in rows:
        status = row.get("admin_status") or "Pending"

        if status not in totals:
            continue

        totals[status]["count"] += 1
        totals[status]["amount"] += _number(
            row.get("total_amount")
        )

    return totals


def _total_amount(rows):
    """Calculate the total quotation amount."""
    return sum(
        _number(row.get("total_amount"))
        for row in rows
    )


def build_report_export(rows, title, period, output_format):
    """Generate a quotation report in PDF, CSV, or XLSX format."""
    generated_at = datetime.now(timezone.utc).strftime(
        "%Y-%m-%d %H:%M UTC"
    )

    rows = list(rows)

    if output_format == "pdf":
        return _build_report_pdf(
            rows, title, period, generated_at
        )

    if output_format == "csv":
        return _build_report_csv(
            rows, title, period, generated_at
        )

    if output_format == "xlsx":
        return _build_report_xlsx(
            rows, title, period, generated_at
        )

    raise ValueError(
        f"Unsupported report format: {output_format}"
    )


def build_quotation_pdf(quotation, pricing_snapshot):
    """Generate an individual customer quotation PDF."""
    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=20 * mm,
        leftMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )

    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="QuotationBrand",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=20,
            leading=25,
            textColor=colors.HexColor("#153756"),
            alignment=TA_CENTER,
            spaceAfter=4,
        )
    )

    styles.add(
        ParagraphStyle(
            name="QuotationSubtitle",
            parent=styles["Normal"],
            fontSize=10,
            textColor=colors.HexColor("#60758a"),
            alignment=TA_CENTER,
            spaceAfter=16,
        )
    )

    styles.add(
        ParagraphStyle(
            name="QuotationSection",
            parent=styles["Heading2"],
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#153756"),
            spaceBefore=12,
            spaceAfter=7,
        )
    )

    styles.add(
        ParagraphStyle(
            name="QuotationValue",
            parent=styles["Normal"],
            fontSize=9,
            leading=13,
        )
    )

    styles.add(
        ParagraphStyle(
            name="QuotationAmount",
            parent=styles["Normal"],
            fontSize=10,
            leading=13,
            alignment=TA_RIGHT,
        )
    )

    def paragraph(value):
        safe_value = escape(
            str(value if value is not None else "—")
        )
        return Paragraph(
            safe_value,
            styles["QuotationValue"],
        )

    pricing = pricing_snapshot.get("pricing") or {}
    route = pricing_snapshot.get("route") or {}

    charge_rows = [
        ("Base Freight", pricing.get("base_freight_usd")),
        ("Fuel Surcharge", pricing.get("fuel_surcharge_usd")),
        ("Port Charge", pricing.get("port_charge_usd")),
        ("Risk Surcharge", pricing.get("risk_surcharge_usd")),
    ]

    content = [
        Paragraph(
            "Agentic Maritime Brokerage",
            styles["QuotationBrand"],
        ),
        Paragraph(
            "Freight Quotation",
            styles["QuotationSubtitle"],
        ),
        Paragraph(
            f"Quotation #{escape(str(quotation.get('id', '—')))}",
            styles["Heading1"],
        ),
        Paragraph(
            "Customer Details",
            styles["QuotationSection"],
        ),
    ]

    details = [
        ("Customer", quotation.get("customer_name")),
        ("Email", quotation.get("customer_email")),
        ("Origin Port", quotation.get("origin")),
        ("Destination Port", quotation.get("destination")),
        ("Cargo Type", quotation.get("cargo_type")),
        ("Containers", quotation.get("containers")),
        ("Service Level", quotation.get("service_level")),
        (
            "Recommended Route",
            route.get("recommended_route")
            or quotation.get("route_id"),
        ),
        ("Quotation Status", quotation.get("admin_status")),
        ("Generated Date", quotation.get("created_at")),
    ]

    details_table = Table(
        [
            [paragraph(label), paragraph(value)]
            for label, value in details
        ],
        colWidths=[48 * mm, 112 * mm],
    )

    details_table.setStyle(
        TableStyle(
            [
                (
                    "BACKGROUND",
                    (0, 0),
                    (0, -1),
                    colors.HexColor("#f1f5f8"),
                ),
                (
                    "TEXTCOLOR",
                    (0, 0),
                    (0, -1),
                    colors.HexColor("#42586c"),
                ),
                (
                    "FONTNAME",
                    (0, 0),
                    (0, -1),
                    "Helvetica-Bold",
                ),
                (
                    "GRID",
                    (0, 0),
                    (-1, -1),
                    0.35,
                    colors.HexColor("#dce4ea"),
                ),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )

    content.extend(
        [
            details_table,
            Paragraph(
                "Freight and Applicable Charges",
                styles["QuotationSection"],
            ),
        ]
    )

    charges = [
        [
            Paragraph("<b>Charge</b>", styles["QuotationValue"]),
            Paragraph(
                "<b>Amount (USD)</b>",
                styles["QuotationAmount"],
            ),
        ]
    ]

    has_stored_charges = False

    for label, amount in charge_rows:
        if amount is None:
            continue

        has_stored_charges = True

        charges.append(
            [
                paragraph(label),
                Paragraph(
                    _money(amount),
                    styles["QuotationAmount"],
                ),
            ]
        )

    if not has_stored_charges:
        charges.append(
            [
                paragraph(
                    "Charge breakdown unavailable in saved quotation data"
                ),
                Paragraph(
                    "—",
                    styles["QuotationAmount"],
                ),
            ]
        )

    charges.append(
        [
            Paragraph(
                "<b>Total Quotation Amount</b>",
                styles["QuotationValue"],
            ),
            Paragraph(
                f"<b>{_money(quotation.get('total_amount'))}</b>",
                styles["QuotationAmount"],
            ),
        ]
    )

    charges_table = Table(
        charges,
        colWidths=[110 * mm, 50 * mm],
    )

    charges_table.setStyle(
        TableStyle(
            [
                (
                    "BACKGROUND",
                    (0, 0),
                    (-1, 0),
                    colors.HexColor("#eaf1f6"),
                ),
                (
                    "BACKGROUND",
                    (0, -1),
                    (-1, -1),
                    colors.HexColor("#f1f5f8"),
                ),
                (
                    "GRID",
                    (0, 0),
                    (-1, -1),
                    0.35,
                    colors.HexColor("#dce4ea"),
                ),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )

    content.extend(
        [
            charges_table,
            Spacer(1, 14),
            Paragraph(
                "This document reflects the quotation and pricing "
                "details saved at the time it was generated.",
                styles["Italic"],
            ),
        ]
    )

    document.build(content)

    return buffer.getvalue()


def _build_report_csv(rows, title, period, generated_at):
    """Create a CSV quotation report."""
    output = StringIO(newline="")
    writer = csv.writer(output)

    writer.writerow([title])
    writer.writerow(["Period", period])
    writer.writerow(["Generated", generated_at])
    writer.writerow([])

    writer.writerow(
        [
            "Quotation Status",
            "Quotation Count",
            "Total Amount (USD)",
        ]
    )

    status_totals = _status_totals(rows)

    for status in REPORT_STATUSES:
        totals = status_totals[status]

        writer.writerow(
            [
                status,
                totals["count"],
                f"{totals['amount']:.2f}",
            ]
        )

    writer.writerow([])
    writer.writerow(
        [label for _, label in REPORT_COLUMNS]
    )

    for row in rows:
        writer.writerow(
            [
                _spreadsheet_value(row.get(key, ""))
                for key, _ in REPORT_COLUMNS
            ]
        )

    writer.writerow([])

    writer.writerow(
        [
            "Totals",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            len(rows),
            f"{_total_amount(rows):.2f}",
            "",
            "",
        ]
    )

    return output.getvalue().encode("utf-8-sig"), "csv"


def _build_report_xlsx(rows, title, period, generated_at):
    """Create a formatted Excel quotation report."""
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Quotation Report"

    worksheet.merge_cells(
        start_row=1,
        start_column=1,
        end_row=1,
        end_column=len(REPORT_COLUMNS),
    )

    title_cell = worksheet.cell(
        row=1,
        column=1,
        value=_spreadsheet_value(title),
    )

    title_cell.font = Font(
        size=16,
        bold=True,
        color="153756",
    )

    worksheet.cell(row=2, column=1, value="Period")
    worksheet.cell(
        row=2,
        column=2,
        value=_spreadsheet_value(period),
    )

    worksheet.cell(row=3, column=1, value="Generated")
    worksheet.cell(
        row=3,
        column=2,
        value=generated_at,
    )

    worksheet.append([""])

    worksheet.append(
        [
            "Quotation Status",
            "Quotation Count",
            "Total Amount (USD)",
        ]
    )

    status_header_row = worksheet.max_row

    status_totals = _status_totals(rows)

    for status in REPORT_STATUSES:
        totals = status_totals[status]

        worksheet.append(
            [
                status,
                totals["count"],
                totals["amount"],
            ]
        )

    worksheet.append([""])

    worksheet.append(
        [label for _, label in REPORT_COLUMNS]
    )

    header_row = worksheet.max_row

    for row in rows:
        worksheet.append(
            [
                _spreadsheet_value(row.get(key, ""))
                for key, _ in REPORT_COLUMNS
            ]
        )

        worksheet.cell(
            row=worksheet.max_row,
            column=10,
        ).number_format = '"$"#,##0.00'

    total_row = worksheet.max_row + 1

    worksheet.cell(
        row=total_row,
        column=1,
        value="Totals",
    )

    worksheet.cell(
        row=total_row,
        column=9,
        value=len(rows),
    )

    worksheet.cell(
        row=total_row,
        column=10,
        value=_total_amount(rows),
    )

    worksheet.cell(
        row=total_row,
        column=10,
    ).number_format = '"$"#,##0.00'

    # Style the report headers.
    header_fill = PatternFill(
        fill_type="solid",
        fgColor="153756",
    )

    header_font = Font(
        bold=True,
        color="FFFFFF",
    )

    header_alignment = Alignment(
        vertical="center",
        horizontal="center",
        wrap_text=True,
    )

    for row_number in (status_header_row, header_row):
        for cell in worksheet[row_number]:
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = header_alignment

    # Style the totals row.
    total_fill = PatternFill(
        fill_type="solid",
        fgColor="EAF1F6",
    )

    for cell in worksheet[total_row]:
        cell.font = Font(bold=True)
        cell.fill = total_fill

    # Format the status summary amounts.
    for row_number in range(
        status_header_row + 1,
        status_header_row + len(REPORT_STATUSES) + 1,
    ):
        worksheet.cell(
            row=row_number,
            column=3,
        ).number_format = '"$"#,##0.00'

    # Set column widths.
    widths = [
        14, 22, 30, 20, 20, 20,
        16, 20, 12, 22, 18, 22,
    ]

    for index, width in enumerate(widths, start=1):
        column_letter = get_column_letter(index)
        worksheet.column_dimensions[column_letter].width = width

    # Keep the heading visible while scrolling.
    worksheet.freeze_panes = f"A{header_row + 1}"

    # Enable filtering for quotation records.
    worksheet.auto_filter.ref = (
        f"A{header_row}:L{max(header_row, total_row - 1)}"
    )

    output = BytesIO()
    workbook.save(output)

    return output.getvalue(), "xlsx"


def _build_report_pdf(rows, title, period, generated_at):
    """Create a landscape PDF quotation report."""
    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        rightMargin=10 * mm,
        leftMargin=10 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )

    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="ReportTitle",
            parent=styles["Title"],
            fontSize=16,
            leading=20,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#153756"),
            spaceAfter=7,
        )
    )

    styles.add(
        ParagraphStyle(
            name="ReportCell",
            parent=styles["BodyText"],
            fontSize=6.5,
            leading=8,
        )
    )

    styles.add(
        ParagraphStyle(
            name="ReportCellRight",
            parent=styles["ReportCell"],
            alignment=TA_RIGHT,
        )
    )

    styles.add(
        ParagraphStyle(
            name="ReportMeta",
            parent=styles["Normal"],
            fontSize=8,
            textColor=colors.HexColor("#60758a"),
            alignment=TA_CENTER,
        )
    )

    content = [
        Paragraph(
            escape(str(title)),
            styles["ReportTitle"],
        ),
        Paragraph(
            f"Period: {escape(str(period))} &nbsp;&nbsp; "
            f"Generated: {escape(str(generated_at))}",
            styles["ReportMeta"],
        ),
        Spacer(1, 10),
    ]

    summary = [
        [
            "Quotation Status",
            "Quotation Count",
            "Total Amount (USD)",
        ]
    ]

    status_totals = _status_totals(rows)

    for status in REPORT_STATUSES:
        totals = status_totals[status]

        summary.append(
            [
                status,
                str(totals["count"]),
                _money(totals["amount"]),
            ]
        )

    summary_table = Table(
        summary,
        colWidths=[55 * mm, 38 * mm, 48 * mm],
    )

    summary_table.setStyle(
        TableStyle(
            [
                (
                    "BACKGROUND",
                    (0, 0),
                    (-1, 0),
                    colors.HexColor("#153756"),
                ),
                (
                    "TEXTCOLOR",
                    (0, 0),
                    (-1, 0),
                    colors.white,
                ),
                (
                    "FONTNAME",
                    (0, 0),
                    (-1, 0),
                    "Helvetica-Bold",
                ),
                (
                    "GRID",
                    (0, 0),
                    (-1, -1),
                    0.35,
                    colors.HexColor("#dce4ea"),
                ),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )

    content.extend(
        [
            summary_table,
            Spacer(1, 12),
        ]
    )

    cell_style = styles["ReportCell"]

    header = [
        Paragraph(
            f"<b>{escape(label)}</b>",
            cell_style,
        )
        for _, label in REPORT_COLUMNS
    ]

    data = [header]

    for row in rows:
        report_cells = []

        for key, _ in REPORT_COLUMNS:
            value = row.get(key)

            if key == "total_amount":
                display_value = _money(value)
            else:
                display_value = (
                    str(value) if value is not None else "—"
                )

            report_cells.append(
                Paragraph(
                    escape(display_value),
                    cell_style,
                )
            )

        data.append(report_cells)

    data.append(
        [
            Paragraph("<b>Totals</b>", cell_style),
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            Paragraph(
                f"<b>{len(rows)}</b>",
                styles["ReportCellRight"],
            ),
            Paragraph(
                f"<b>{_money(_total_amount(rows))}</b>",
                styles["ReportCellRight"],
            ),
            "",
            "",
        ]
    )

    widths = [
        18, 41, 54, 36, 36, 39,
        28, 38, 21, 34, 30, 43,
    ]

    available_width = landscape(A4)[0] - 20 * mm

    table = Table(
        data,
        colWidths=[
            available_width * width / sum(widths)
            for width in widths
        ],
        repeatRows=1,
    )

    table_styles = [
        (
            "BACKGROUND",
            (0, 0),
            (-1, 0),
            colors.HexColor("#153756"),
        ),
        (
            "TEXTCOLOR",
            (0, 0),
            (-1, 0),
            colors.white,
        ),
        (
            "GRID",
            (0, 0),
            (-1, -1),
            0.3,
            colors.HexColor("#dce4ea"),
        ),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        (
            "BACKGROUND",
            (0, -1),
            (-1, -1),
            colors.HexColor("#eaf1f6"),
        ),
        (
            "FONTNAME",
            (0, 0),
            (-1, 0),
            "Helvetica-Bold",
        ),
        ("FONTSIZE", (0, 0), (-1, -1), 6.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]

    if len(rows) > 1:
        table_styles.append(
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -2),
                [
                    colors.white,
                    colors.HexColor("#f6f8fa"),
                ],
            )
        )

    table.setStyle(TableStyle(table_styles))

    content.append(table)

    document.build(content)

    return buffer.getvalue(), "pdf"
