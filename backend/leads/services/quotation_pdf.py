"""
Generate quotation PDF using xhtml2pdf.
"""
from io import BytesIO
from django.template.loader import render_to_string


def generate_quotation_pdf(quotation):
    try:
        from xhtml2pdf import pisa
    except ImportError:
        return None, 'xhtml2pdf not installed'

    html = render_to_string('quotation.html', {'quotation': quotation})
    buf = BytesIO()
    result = pisa.CreatePDF(html, dest=buf)
    if result.err:
        return None, f'PDF generation error: {result.err}'
    return buf.getvalue(), None
