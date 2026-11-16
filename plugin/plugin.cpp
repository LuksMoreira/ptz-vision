#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <winhttp.h>

#include <obs-module.h>
#include <obs-frontend-api.h>
#include <browser-panel.hpp>

#include <QDockWidget>
#include <QDir>
#include <QFileInfo>
#include <QLabel>
#include <QPointer>
#include <QTimer>
#include <QVBoxLayout>

OBS_DECLARE_MODULE()

namespace {
constexpr auto dockId = "ptz-vision";
constexpr auto title = "PTZ Vision";
constexpr auto dockUrl = "http://127.0.0.1:8758/obs";
// A separately running PTZ Vision service may still serve the previous layout.
constexpr auto fixLegacyPad = R"js(
(() => {
  const pad = document.querySelector('.pad');
  const left = pad?.querySelector('[data-direction="left"]');
  if (!left || getComputedStyle(left).gridColumnStart !== 'auto') return;
  const positions = { up:'1 / 2', left:'2 / 1', stop:'2 / 2', right:'2 / 3', down:'3 / 2' };
  for (const button of pad.querySelectorAll('button')) {
    const position = positions[button.dataset.direction || button.id];
    if (position) button.style.gridArea = position;
  }
})();
)js";
constexpr auto loopback = L"127.0.0.1";
constexpr INTERNET_PORT port = 8758;

QPointer<QWidget> panel;
QPointer<QLabel> message;
QPointer<QTimer> startup;
QCef *browser = nullptr;
HANDLE backendJob = nullptr;
HANDLE backendProcess = nullptr;

bool localRequest(bool release)
{
	HINTERNET session = WinHttpOpen(L"PTZ Vision", WINHTTP_ACCESS_TYPE_NO_PROXY, nullptr, nullptr, 0);
	if (!session)
		return false;
	WinHttpSetTimeouts(session, 120, 120, 120, release ? 1600 : 120);
	HINTERNET connection = WinHttpConnect(session, loopback, port, 0);
	HINTERNET request = connection
				    ? WinHttpOpenRequest(connection, release ? L"POST" : L"GET",
							 release ? L"/release" : L"/health", nullptr, nullptr,
							 WINHTTP_DEFAULT_ACCEPT_TYPES, 0)
				    : nullptr;
	bool success = false;
	if (request) {
		DWORD features = WINHTTP_DISABLE_REDIRECTS;
		WinHttpSetOption(request, WINHTTP_OPTION_DISABLE_FEATURE, &features, sizeof(features));
		const wchar_t *headers = release ? L"Origin: http://127.0.0.1:8758\r\n" : nullptr;
		if (WinHttpSendRequest(request, headers, headers ? DWORD(-1) : 0, nullptr, 0, 0, 0) &&
		    WinHttpReceiveResponse(request, nullptr)) {
			if (release) {
				success = true;
			} else {
				wchar_t value[8] = {};
				DWORD size = sizeof(value);
				success = WinHttpQueryHeaders(request, WINHTTP_QUERY_CUSTOM, L"X-PTZ-Vision", value,
							      &size, WINHTTP_NO_HEADER_INDEX) &&
					  value[0] == L'1' && value[1] == L'\0';
			}
		}
		WinHttpCloseHandle(request);
	}
	if (connection)
		WinHttpCloseHandle(connection);
	WinHttpCloseHandle(session);
	return success;
}

bool startBackend()
{
	if (localRequest(false))
		return true;

	const char *dataPath = obs_get_module_data_path(obs_current_module());
	if (!dataPath)
		return false;
	const auto directory = QDir::toNativeSeparators(QFileInfo(QString::fromUtf8(dataPath)).absoluteFilePath())
				       .toStdWString();
	const auto executable = directory + L"\\node.exe";
	const auto script = directory + L"\\servidor.cjs";
	auto command = L"\"" + executable + L"\" \"" + script + L"\"";

	HANDLE job = CreateJobObjectW(nullptr, nullptr);
	if (!job)
		return false;
	JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {};
	limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
	if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) {
		CloseHandle(job);
		return false;
	}

	STARTUPINFOW options = {};
	options.cb = sizeof(options);
	PROCESS_INFORMATION process = {};
	if (!CreateProcessW(executable.c_str(), command.data(), nullptr, nullptr, FALSE,
			    CREATE_NO_WINDOW | CREATE_SUSPENDED, nullptr, directory.c_str(), &options, &process)) {
		blog(LOG_WARNING, "[PTZ Vision] Falha ao iniciar o backend (Windows %lu)", GetLastError());
		CloseHandle(job);
		return false;
	}
	if (!AssignProcessToJobObject(job, process.hProcess) || ResumeThread(process.hThread) == DWORD(-1)) {
		blog(LOG_WARNING, "[PTZ Vision] Falha ao supervisionar o backend (Windows %lu)", GetLastError());
		TerminateProcess(process.hProcess, 1);
		CloseHandle(process.hThread);
		CloseHandle(process.hProcess);
		CloseHandle(job);
		return false;
	}
	CloseHandle(process.hThread);
	backendJob = job;
	backendProcess = process.hProcess;
	blog(LOG_INFO, "[PTZ Vision] Serviço local iniciado (PID %lu).", process.dwProcessId);
	return true;
}

void stopBackend()
{
	if (backendProcess && WaitForSingleObject(backendProcess, 0) == WAIT_TIMEOUT)
		localRequest(true);
	if (backendJob)
		CloseHandle(backendJob);
	if (backendProcess)
		CloseHandle(backendProcess);
	backendJob = nullptr;
	backendProcess = nullptr;
}

void showFailure(const char *text)
{
	if (message)
		message->setText(QString::fromUtf8(text));
	blog(LOG_WARNING, "[PTZ Vision] %s", text);
}

void connectPanel()
{
	if (!panel)
		return;
	auto attempts = 0;
	startup = new QTimer(panel);
	QObject::connect(startup, &QTimer::timeout, panel, [attempts]() mutable {
		if (browser->initialized() && localRequest(false)) {
			startup->stop();
			QCefWidget *widget = browser->create_widget(panel, dockUrl, nullptr);
			if (!widget) {
				showFailure("O navegador do OBS não conseguiu abrir o painel.");
				return;
			}
			widget->setStartupScript(fixLegacyPad);
			panel->layout()->addWidget(widget);
			message->hide();
			blog(LOG_INFO, "[PTZ Vision] Painel conectado ao backend local.");
		} else if (++attempts >= 40) {
			startup->stop();
			DWORD code = 0;
			if (backendProcess && GetExitCodeProcess(backendProcess, &code) && code != STILL_ACTIVE)
				blog(LOG_WARNING, "[PTZ Vision] Serviço local encerrou com código %lu.", code);
			showFailure("O painel não conseguiu iniciar. Verifique o log do OBS.");
		}
	});
	startup->start(150);
}

void onFrontendEvent(enum obs_frontend_event event, void *)
{
	if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING) {
		blog(LOG_INFO, "[PTZ Vision] Preparando painel.");
		if (obs_browser_qcef_version() != 3 || !(browser = obs_browser_init_panel())) {
			showFailure("O navegador integrado do OBS está indisponível.");
			return;
		}
		browser->init_browser();
		connectPanel();
	} else if (event == OBS_FRONTEND_EVENT_EXIT) {
		if (startup)
			startup->stop();
		if (panel)
			obs_frontend_remove_dock(dockId);
		stopBackend();
		delete browser;
		browser = nullptr;
	}
}
} // namespace

const char *obs_module_name(void)
{
	return title;
}

const char *obs_module_description(void)
{
	return "Controle VISCA, rastreamento e presets para a câmera Runpu.";
}

bool obs_module_load(void)
{
	auto *widget = new QWidget();
	widget->setAttribute(Qt::WA_NativeWindow);
	widget->setMinimumSize(245, 180);
	auto *layout = new QVBoxLayout(widget);
	layout->setContentsMargins(0, 0, 0, 0);
	auto *label = new QLabel(QString::fromUtf8("Iniciando PTZ Vision…"), widget);
	label->setAlignment(Qt::AlignCenter);
	label->setWordWrap(true);
	layout->addWidget(label);
	if (!obs_frontend_add_dock_by_id(dockId, title, widget)) {
		delete widget;
		return false;
	}
	if (auto *dock = qobject_cast<QDockWidget *>(widget->parentWidget()))
		dock->resize(380, 650);
	panel = widget;
	message = label;
	if (!startBackend())
		showFailure("Não foi possível iniciar o serviço local do PTZ Vision.");
	obs_frontend_add_event_callback(onFrontendEvent, nullptr);
	return true;
}

void obs_module_unload(void)
{
	stopBackend();
}
