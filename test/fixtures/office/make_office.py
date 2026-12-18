"""Generate the synthetic Office files used by test/e2e/office.mjs.

All content is invented. Run with python-pptx 1.0.2 and openpyxl 3.1.5:

    python test/fixtures/office/make_office.py

The generated files are committed so the tests need no Python.
"""
import copy
import datetime
import os
import zipfile

from lxml import etree
from openpyxl import Workbook
from openpyxl.styles import Font
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.dml import MSO_THEME_COLOR, MSO_LINE_DASH_STYLE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.util import Emu, Inches, Pt

HERE = os.path.dirname(os.path.abspath(__file__))
A = "http://schemas.openxmlformats.org/drawingml/2006/main"


# --------------------------------------------------------------------------- Word

def make_docx(path):
    W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    d1 = 'w:author="Alex Reviewer" w:date="2026-11-03T09:15:00Z"'
    d2 = 'w:author="Sam Editor" w:date="2026-11-04T16:40:00Z"'
    body = f"""
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Supplier agreement - draft 3</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">The supplier shall deliver the goods within </w:t></w:r>
  <w:del w:id="1" {d1}><w:r><w:delText>thirty</w:delText></w:r></w:del>
  <w:ins w:id="2" {d1}><w:r><w:t>fourteen</w:t></w:r></w:ins>
  <w:r><w:t xml:space="preserve"> days of the order date.</w:t></w:r></w:p>
<w:p><w:commentRangeStart w:id="10"/><w:r><w:t xml:space="preserve">Payment is due on receipt of a valid invoice.</w:t></w:r><w:commentRangeEnd w:id="10"/>
  <w:r><w:commentReference w:id="10"/></w:r>
  <w:ins w:id="3" {d2}><w:r><w:t xml:space="preserve"> Late payment incurs interest at 2% per month.</w:t></w:r></w:ins></w:p>
<w:p><w:moveFrom w:id="4" {d2}><w:r><w:t>This clause was moved.</w:t></w:r></w:moveFrom>
  <w:r><w:t xml:space="preserve"> Both parties may terminate with notice.</w:t></w:r>
  <w:moveTo w:id="5" {d2}><w:r><w:t xml:space="preserve"> This clause was moved.</w:t></w:r></w:moveTo></w:p>
<w:p><w:r><w:t xml:space="preserve">Signed for the supplier.</w:t></w:r><w:commentRangeStart w:id="11"/><w:r><w:t xml:space="preserve"> Signature block</w:t></w:r><w:commentRangeEnd w:id="11"/><w:r><w:commentReference w:id="11"/></w:r></w:p>
"""
    document = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document {W}><w:body>{body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>"""
    comments = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments {W}>
<w:comment w:id="10" w:author="Alex Reviewer" w:date="2026-11-03T09:20:00Z" w:initials="AR"><w:p><w:r><w:t>Should this be 30 days net?</w:t></w:r></w:p></w:comment>
<w:comment w:id="11" w:author="Sam Editor" w:date="2026-11-04T16:45:00Z" w:initials="SE"><w:p><w:r><w:t>Add a second signatory.</w:t></w:r></w:p></w:comment>
</w:comments>"""
    styles = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles {W}><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:after="160"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>"""
    ct = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>"""
    rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"""
    doc_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>"""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/_rels/document.xml.rels", doc_rels)
        z.writestr("word/document.xml", document)
        z.writestr("word/comments.xml", comments)
        z.writestr("word/styles.xml", styles)


# --------------------------------------------------------------------------- Excel

def make_xlsx(path):
    """Formulas written by openpyxl carry no cached results (like many exported reports)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Sales"
    ws.append(["Region", "Q1", "Q2", "Q3", "Q4", "Total", "Share", "Rating"])
    rows = [("North", 1200, 1350.5, 1500, 1720), ("South", 980, 1010, 990, 1205), ("East", 2210, 2005, 2390, 2540), ("West", 640, 720.25, 810, 905)]
    for i, r in enumerate(rows, start=2):
        ws.append(list(r))
        ws[f"F{i}"] = f"=SUM(B{i}:E{i})"
        ws[f"G{i}"] = f"=F{i}/$F$7"
        ws[f"G{i}"].number_format = "0.0%"
        ws[f"H{i}"] = f'=IF(F{i}>5000,"High",IF(F{i}>4000,"Medium","Low"))'
    ws["A7"] = "Total"
    ws["A7"].font = Font(bold=True)
    for col in "BCDEF":
        ws[f"{col}7"] = f"=SUM({col}2:{col}5)"
        ws[f"{col}7"].number_format = "#,##0.00"
    ws["A9"] = "Average Q4"
    ws["B9"] = "=AVERAGE(E2:E5)"
    ws["B9"].number_format = "#,##0.0"
    ws["A10"] = "Regions above 4000"
    ws["B10"] = '=COUNTIF(F2:F5,">4000")'
    ws["A11"] = "East total (lookup)"
    ws["B11"] = '=VLOOKUP("East",A2:F5,6,FALSE)'
    ws["A12"] = "North + South Q1"
    ws["B12"] = '=SUMIF(A2:A5,"North",B2:B5)+SUMIF(A2:A5,"South",B2:B5)'
    ws["A13"] = "Best region"
    ws["B13"] = "=INDEX(A2:A5,MATCH(MAX(F2:F5),F2:F5,0))"
    ws["A14"] = "Report date"
    ws["B14"] = "=DATE(2026,12,18)"
    ws["B14"].number_format = "dd mmm yyyy"
    ws["A15"] = "Label"
    ws["B15"] = '="Total: "&TEXT(F7,"#,##0")'
    ws["A16"] = "Rounded"
    ws["B16"] = "=ROUND(G4*100,1)"
    ws["A17"] = "Error check"
    ws["B17"] = "=IFERROR(1/0,\"n/a\")"

    s2 = wb.create_sheet("Summary")
    s2["A1"] = "Grand total"
    s2["B1"] = "=Sales!F7"
    s2["B1"].number_format = "#,##0.00"
    s2["A2"] = "Regions"
    s2["B2"] = "=COUNTA(Sales!A2:A5)"
    s2["A3"] = "Max quarter"
    s2["B3"] = "=MAX(Sales!B7:E7)"
    wb.properties.creator = wb.properties.lastModifiedBy = "Calyx tests"
    wb.save(path)


# --------------------------------------------------------------------------- PowerPoint

def _arrow(connector, head=None, tail="triangle"):
    ln = connector.line._get_or_add_ln()
    for tag, kind in (("headEnd", head), ("tailEnd", tail)):
        if kind:
            e = etree.SubElement(ln, f"{{{A}}}{tag}")
            e.set("type", kind)
            e.set("w", "med")
            e.set("len", "med")


def make_pptx(path):
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    title_only = prs.slide_layouts[5]

    # Slide 1: process diagram with shapes, connectors and arrows (theme colours via style refs).
    s = prs.slides.add_slide(title_only)
    s.shapes.title.text = "Order process"
    boxes = []
    for i, label in enumerate(["Order received", "Credit check", "Ship goods", "Invoice"]):
        shp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8 + i * 3.1), Inches(2.6), Inches(2.4), Inches(1.2))
        shp.text_frame.text = label
        boxes.append(shp)
    for a, b in zip(boxes, boxes[1:]):
        c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, 0, 0, 0, 0)
        c.begin_connect(a, 3)
        c.end_connect(b, 1)
        _arrow(c)
    dec = s.shapes.add_shape(MSO_SHAPE.DIAMOND, Inches(4.2), Inches(4.7), Inches(2.0), Inches(1.4))
    dec.text_frame.text = "Approved?"
    dec.fill.solid()
    dec.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_2
    el = s.shapes.add_connector(MSO_CONNECTOR.ELBOW, 0, 0, 0, 0)
    el.begin_connect(boxes[1], 2)
    el.end_connect(dec, 0)
    _arrow(el)
    dashed = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(6.4), Inches(5.4), Inches(9.5), Inches(5.4))
    dashed.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    dashed.line.width = Pt(2)
    dashed.line.color.rgb = RGBColor(0xC0, 0x39, 0x2B)
    _arrow(dashed, head="oval", tail="stealth")
    note = s.shapes.add_textbox(Inches(9.6), Inches(5.1), Inches(3), Inches(0.6))
    note.text_frame.text = "Rejected orders return to sales"
    arrow = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(0.8), Inches(6.3), Inches(2.0), Inches(0.7))
    arrow.fill.solid()
    arrow.fill.fore_color.rgb = RGBColor(0x2E, 0x8B, 0x57)
    oval = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(3.2), Inches(6.2), Inches(1.2), Inches(0.9))
    oval.fill.background()
    oval.line.color.theme_color = MSO_THEME_COLOR.ACCENT_1
    oval.line.width = Pt(3)
    tri = s.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE, Inches(4.8), Inches(6.2), Inches(1.0), Inches(0.9))
    tri.rotation = 90
    plain = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(6.4), Inches(6.9), Inches(12.4), Inches(6.9))
    plain.line.color.rgb = RGBColor(0x55, 0x55, 0x55)

    # Slide 2: charts.
    s = prs.slides.add_slide(title_only)
    s.shapes.title.text = "Quarterly figures"
    cd = CategoryChartData()
    cd.categories = ["Q1", "Q2", "Q3", "Q4"]
    cd.add_series("North", (1200, 1350, 1500, 1720))
    cd.add_series("South", (980, 1010, 990, 1205))
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.5), Inches(1.6), Inches(6.2), Inches(4.6), cd)
    gf.chart.has_legend = True
    gf.chart.legend.position = XL_LEGEND_POSITION.BOTTOM
    gf.chart.legend.include_in_layout = False
    pie = CategoryChartData()
    pie.categories = ["North", "South", "East", "West"]
    pie.add_series("Share", (5770, 4185, 9145, 3075))
    pg = s.shapes.add_chart(XL_CHART_TYPE.PIE, Inches(7.0), Inches(1.6), Inches(5.8), Inches(4.6), pie)
    pg.chart.has_legend = True
    pg.chart.legend.position = XL_LEGEND_POSITION.RIGHT

    # Slide 3: line chart, table and a group.
    s = prs.slides.add_slide(title_only)
    s.shapes.title.text = "Trend and detail"
    ln = CategoryChartData()
    ln.categories = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
    ln.add_series("Orders", (120, 135, 128, 160, 172, 190))
    s.shapes.add_chart(XL_CHART_TYPE.LINE_MARKERS, Inches(0.5), Inches(1.6), Inches(6.0), Inches(4.2), ln)
    tbl = s.shapes.add_table(4, 3, Inches(7.0), Inches(1.8), Inches(5.6), Inches(2.0)).table
    data = [("Region", "Orders", "Change"), ("North", "1,720", "+14.7%"), ("South", "1,205", "+21.7%"), ("East", "2,540", "+6.3%")]
    for r, row in enumerate(data):
        for c, v in enumerate(row):
            tbl.cell(r, c).text = v
    g = s.shapes.add_group_shape()
    g1 = g.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(7.0), Inches(4.4), Inches(2.6), Inches(1.0))
    g1.text_frame.text = "Grouped box"
    g2 = g.shapes.add_shape(MSO_SHAPE.CHEVRON, Inches(9.9), Inches(4.4), Inches(1.4), Inches(1.0))
    g2.fill.solid()
    g2.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_6
    gl = g.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(7.0), Inches(5.7), Inches(11.3), Inches(5.7))
    _arrow(gl, head="triangle", tail="triangle")

    # Slide 4: freeform, cropped picture, background and a graphic on the slide master.
    s = prs.slides.add_slide(title_only)
    s.shapes.title.text = "Pictures and freeforms"
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = RGBColor(0xF4, 0xF1, 0xEA)
    ff = s.shapes.build_freeform(1, 2.2, scale=Inches(1))
    ff.add_line_segments([(4, 2.2), (3.4, 3.8), (1.6, 3.8)], close=True)
    free = ff.convert_to_shape()
    free.fill.solid()
    free.fill.fore_color.rgb = RGBColor(0x8E, 0x44, 0xAD)
    png = os.path.join(HERE, "_tmp.png")
    _make_png(png)
    pic = s.shapes.add_picture(png, Inches(5), Inches(2), Inches(3), Inches(2))
    pic.crop_left = 0.25
    pic.crop_right = 0.25
    os.remove(png)
    # python-pptx cannot add shapes to the master directly: draw on the slide, then move it.
    bar = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, prs.slide_height - Inches(0.25), prs.slide_width, Inches(0.25))
    bar.fill.solid()
    bar.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_2
    bar.line.fill.background()
    bar.name = "Master accent bar"
    el = bar._element
    el.getparent().remove(el)
    prs.slide_master.shapes._spTree.append(el)

    cp = prs.core_properties
    cp.author = cp.last_modified_by = "Calyx tests"
    cp.comments = "Synthetic test file"
    prs.save(path)
    _add_smartart(path)


def _make_png(path):
    from PIL import Image
    img = Image.new("RGB", (300, 100))
    for x in range(300):
        for y in range(100):
            img.putpixel((x, y), (255, 0, 0) if x < 75 else (0, 0, 255) if x >= 225 else (0, 160, 0))
    img.save(path)


def _add_smartart(path):
    """Add a SmartArt frame to slide 4 the way PowerPoint stores it (data model + stored drawing)."""
    P = "http://schemas.openxmlformats.org/presentationml/2006/main"
    R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    with zipfile.ZipFile(path) as z:
        parts = {n: z.read(n) for n in z.namelist()}
    slide = "ppt/slides/slide4.xml"
    rels = "ppt/slides/_rels/slide4.xml.rels"
    data = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst/><dgm:cxnLst/><dgm:bg/><dgm:whole/><dgm:extLst><a:ext uri="http://schemas.microsoft.com/office/drawing/2008/diagram"><dsp:dataModelExt xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" relId="rIdDrw1" minVer="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:ext></dgm:extLst></dgm:dataModel>"""
    def box(i, x, text):
        return f"""<dsp:sp modelId="{{0000000{i}-0000-0000-0000-000000000000}}"><dsp:nvSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr><a:xfrm><a:off x="{x}" y="0"/><a:ext cx="1800000" cy="900000"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent{i}"/></a:solidFill><a:ln><a:noFill/></a:ln></dsp:spPr><dsp:style><a:lnRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:lnRef><a:fillRef idx="1"><a:scrgbClr r="0" g="0" b="0"/></a:fillRef><a:effectRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dsp:style><dsp:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-GB" sz="1800"/><a:t>{text}</a:t></a:r></a:p></dsp:txBody><dsp:txXfrm><a:off x="{x}" y="0"/><a:ext cx="1800000" cy="900000"/></dsp:txXfrm></dsp:sp>"""
    drawing = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<dsp:drawing xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dsp:spTree><dsp:nvGrpSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/>{box(1, 0, "Plan")}{box(2, 2200000, "Build")}{box(3, 4400000, "Review")}</dsp:spTree></dsp:drawing>"""
    frame = f"""<p:graphicFrame xmlns:p="{P}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="{R}"><p:nvGraphicFramePr><p:cNvPr id="90" name="Diagram 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="914400" y="4800000"/><a:ext cx="6200000" cy="900000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"><dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rIdDgm1" r:lo="rIdDgm2" r:qs="rIdDgm3" r:cs="rIdDgm4"/></a:graphicData></a:graphic></p:graphicFrame>"""
    xml = parts[slide].decode("utf-8").replace("</p:spTree>", frame + "</p:spTree>")
    parts[slide] = xml.encode("utf-8")
    r = parts[rels].decode("utf-8").replace("</Relationships>", '<Relationship Id="rIdDgm1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData" Target="../diagrams/data1.xml"/><Relationship Id="rIdDrw1" Type="http://schemas.microsoft.com/office/2007/relationships/diagramDrawing" Target="../diagrams/drawing1.xml"/></Relationships>')
    parts[rels] = r.encode("utf-8")
    parts["ppt/diagrams/data1.xml"] = data.encode("utf-8")
    parts["ppt/diagrams/drawing1.xml"] = drawing.encode("utf-8")
    ct = parts["[Content_Types].xml"].decode("utf-8").replace("</Types>", '<Override PartName="/ppt/diagrams/data1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml"/><Override PartName="/ppt/diagrams/drawing1.xml" ContentType="application/vnd.ms-office.drawingml.diagramDrawing+xml"/></Types>')
    parts["[Content_Types].xml"] = ct.encode("utf-8")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, b in parts.items():
            z.writestr(n, b)


if __name__ == "__main__":
    make_docx(os.path.join(HERE, "Review.docx"))
    make_xlsx(os.path.join(HERE, "Formulas.xlsx"))
    make_pptx(os.path.join(HERE, "Shapes.pptx"))
    print("written:", ", ".join(sorted(f for f in os.listdir(HERE) if not f.endswith(".py"))))
