document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.id !== 'contact-form') return;
  const formStatus = form.querySelector<HTMLElement>('#form-status');
  event.preventDefault();
  if (!form.reportValidity()) return;

  const locale = form.dataset.locale === 'vi' ? 'vi' : 'en';
  const formData = new FormData(form);
  const labelFor = (name: string) => form.querySelector<HTMLLabelElement>(`label[for="${name}"]`)?.textContent?.replace('*', '').trim() ?? name;
  const value = (name: string) => String(formData.get(name) ?? '').trim();
  const displayValue = (name: string) => name === 'service'
    ? form.querySelector<HTMLSelectElement>('#service')?.selectedOptions[0]?.textContent?.trim() ?? value(name)
    : value(name);
  const lines = ['name', 'email', 'service', 'budget', 'deadline', 'brief', 'references']
    .filter((name) => value(name))
    .map((name) => `${labelFor(name)}: ${displayValue(name)}`);
  const subject = locale === 'vi'
    ? `Yêu cầu dự án 3D từ ${value('name')}`
    : `3D project request from ${value('name')}`;
  const body = `${lines.join('\n\n')}\n\n${locale === 'vi' ? 'Gửi qua website portfolio @jiro.' : 'Sent from the @jiro portfolio website.'}`;

  if (formStatus) {
    formStatus.textContent = locale === 'vi'
      ? 'Đang mở ứng dụng email của bạn. Hãy kiểm tra lại brief rồi gửi email.'
      : 'Opening your email app. Review the brief and send the email when ready.';
  }

  const mailto = new URL('mailto:akatsukijiro04@gmail.com');
  mailto.searchParams.set('subject', subject);
  mailto.searchParams.set('body', body);
  window.location.href = mailto.toString();
});
