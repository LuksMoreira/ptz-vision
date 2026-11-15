#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <dshow.h>
#include <wrl/client.h>
#include <algorithm>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;

namespace {
std::string utf8(const std::wstring &value)
{
	const auto count = static_cast<int>(value.size());
	std::string text(WideCharToMultiByte(CP_UTF8, 0, value.data(), count, nullptr, 0, nullptr, nullptr), '\0');
	if (!text.empty())
		WideCharToMultiByte(CP_UTF8, 0, value.data(), count, text.data(), static_cast<int>(text.size()), nullptr, nullptr);
	return text;
}

std::string json(const std::wstring &value)
{
	std::string result = "\"";
	for (unsigned char byte : utf8(value)) {
		if (byte == '"' || byte == '\\') result += '\\';
		if (byte >= 32) result += static_cast<char>(byte);
	}
	return result + "\"";
}

void check(HRESULT result, const char *message)
{
	if (FAILED(result)) throw std::runtime_error(message);
}

struct ComApartment {
	ComApartment() { check(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED), "Falha ao iniciar DirectShow."); }
	~ComApartment() { CoUninitialize(); }
};

struct VideoDevice {
	std::wstring id;
	std::wstring name;
	ComPtr<IMoniker> moniker;
};

std::vector<VideoDevice> devices()
{
	ComPtr<ICreateDevEnum> factory;
	check(CoCreateInstance(CLSID_SystemDeviceEnum, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)),
	      "Falha ao enumerar dispositivos de vídeo.");
	ComPtr<IEnumMoniker> list;
	check(factory->CreateClassEnumerator(CLSID_VideoInputDeviceCategory, &list, 0),
	      "Falha ao listar capturas de vídeo.");
	std::vector<VideoDevice> result;
	if (!list) return result;
	ComPtr<IBindCtx> bind;
	check(CreateBindCtx(0, &bind), "Falha ao abrir catálogo de dispositivos.");
	ComPtr<IMoniker> item;
	while (list->Next(1, item.ReleaseAndGetAddressOf(), nullptr) == S_OK) {
		LPOLESTR id = nullptr;
		if (FAILED(item->GetDisplayName(bind.Get(), nullptr, &id))) continue;
		std::wstring key(id);
		CoTaskMemFree(id);
		std::wstring name = key;
		ComPtr<IPropertyBag> info;
		if (SUCCEEDED(item->BindToStorage(bind.Get(), nullptr, IID_PPV_ARGS(&info)))) {
			VARIANT property;
			VariantInit(&property);
			if (SUCCEEDED(info->Read(L"FriendlyName", &property, nullptr)) && property.vt == VT_BSTR)
				name = property.bstrVal;
			VariantClear(&property);
		}
		result.push_back({key, name, item});
	}
	return result;
}

ComPtr<IAMCameraControl> openDevice(const std::wstring &id)
{
	for (const auto &device : devices()) {
		if (device.id != id) continue;
		ComPtr<IBaseFilter> filter;
		check(device.moniker->BindToObject(nullptr, nullptr, IID_PPV_ARGS(&filter)),
		      "Falha ao abrir a câmera USB.");
		ComPtr<IAMCameraControl> control;
		check(filter.As(&control), "O driver USB não oferece controles de câmera.");
		return control;
	}
	throw std::runtime_error("Dispositivo de vídeo não encontrado.");
}

struct Range {
	long minimum, maximum, step, initial, modes;
};

Range range(IAMCameraControl *control, long property)
{
	Range r = {};
	check(control->GetRange(property, &r.minimum, &r.maximum, &r.step, &r.initial, &r.modes),
	      "O driver não oferece este ajuste.");
	return r;
}

long get(IAMCameraControl *control, long property)
{
	long value, flags;
	check(control->Get(property, &value, &flags), "Falha ao consultar posição USB.");
	return value;
}

void setManual(IAMCameraControl *control, long property, long value, const Range &r)
{
	if (!(r.modes & CameraControl_Flags_Manual)) throw std::runtime_error("O driver não oferece ajuste manual.");
	check(control->Set(property, std::clamp(value, r.minimum, r.maximum), CameraControl_Flags_Manual),
	      "O driver recusou o ajuste USB.");
}

constexpr long axes[] = {CameraControl_Pan, CameraControl_Tilt, CameraControl_Zoom, CameraControl_Focus};

void uvc(int argc, wchar_t **argv)
{
	ComApartment com;
	const std::wstring operation = argv[1];
	if (operation == L"list") {
		std::cout << "[";
		bool first = true;
		for (const auto &device : devices()) {
			if (!first) std::cout << ",";
			first = false;
			std::cout << "{\"id\":" << json(device.id) << ",\"name\":" << json(device.name) << "}";
		}
		std::cout << "]";
		return;
	}
	if (argc < 3) throw std::runtime_error("Selecione a câmera USB.");
	const auto control = openDevice(argv[2]);
	if (operation == L"status") {
		std::cout << "{\"axes\":[";
		for (int i = 0; i < 4; ++i) {
			Range r = {};
			bool supported = SUCCEEDED(control->GetRange(axes[i], &r.minimum, &r.maximum, &r.step, &r.initial, &r.modes));
			std::cout << (i ? "," : "") << (supported && (r.modes & CameraControl_Flags_Manual) ? "true" : "false");
		}
		long value, flags;
		if (SUCCEEDED(control->Get(CameraControl_Focus, &value, &flags)))
			std::cout << "],\"focus\":\"" << ((flags & CameraControl_Flags_Auto) ? "auto" : "manual") << "\"}";
		else std::cout << "],\"focus\":null}";
	} else if (operation == L"step" && argc == 6) {
		int axis = std::stoi(argv[3]);
		if (axis < 0 || axis >= 4) throw std::runtime_error("Eixo USB inválido.");
		auto r = range(control.Get(), axes[axis]);
		auto value = get(control.Get(), axes[axis]);
		setManual(control.Get(), axes[axis],
			  value + (std::max)(1L, r.step) * std::stol(argv[4]) * std::stol(argv[5]), r);
	} else if (operation == L"focus" && argc == 4) {
		auto r = range(control.Get(), CameraControl_Focus);
		auto mode = std::wstring(argv[3]) == L"auto" ? CameraControl_Flags_Auto : CameraControl_Flags_Manual;
		if (!(r.modes & mode)) throw std::runtime_error("Modo de foco não suportado.");
		check(control->Set(CameraControl_Focus, get(control.Get(), CameraControl_Focus), mode),
		      "O driver recusou o modo de foco.");
	} else if (operation == L"position") {
		long values[3];
		for (int i = 0; i < 3; ++i) values[i] = get(control.Get(), axes[i]);
		std::cout << "[" << values[0] << "," << values[1] << "," << values[2] << "]";
	} else if (operation == L"recall" && argc == 6) {
		Range ranges[3];
		for (int i = 0; i < 3; ++i) ranges[i] = range(control.Get(), axes[i]);
		for (int i = 0; i < 3; ++i) setManual(control.Get(), axes[i], std::stol(argv[3 + i]), ranges[i]);
	} else throw std::runtime_error("Operação USB inválida.");
}

struct SerialHandle {
	HANDLE handle;
	~SerialHandle() { if (handle != INVALID_HANDLE_VALUE) CloseHandle(handle); }
};

void serial(int argc, wchar_t **argv)
{
	if (std::wstring(argv[1]) == L"ports") {
		std::cout << "[";
		bool first = true;
		wchar_t target[4096];
		for (int i = 1; i <= 256; ++i) {
			auto port = L"COM" + std::to_wstring(i);
			if (!QueryDosDeviceW(port.c_str(), target, 4096)) continue;
			if (!first) std::cout << ",";
			first = false;
			std::cout << json(port);
		}
		std::cout << "]";
		return;
	}
	if (argc != 6) throw std::runtime_error("Parâmetros seriais inválidos.");
	std::wstring port = L"\\\\.\\" + std::wstring(argv[2]);
	SerialHandle serial{CreateFileW(port.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr)};
	if (serial.handle == INVALID_HANDLE_VALUE) throw std::runtime_error("Porta COM indisponível ou em uso.");
	DCB mode = {};
	mode.DCBlength = sizeof(mode);
	if (!GetCommState(serial.handle, &mode)) throw std::runtime_error("Falha ao consultar a porta COM.");
	mode.BaudRate = std::stoul(argv[3]);
	mode.ByteSize = 8;
	mode.Parity = NOPARITY;
	mode.StopBits = ONESTOPBIT;
	mode.fBinary = TRUE;
	mode.fParity = mode.fOutxCtsFlow = mode.fOutxDsrFlow = mode.fOutX = mode.fInX = FALSE;
	mode.fDtrControl = DTR_CONTROL_ENABLE;
	mode.fRtsControl = RTS_CONTROL_ENABLE;
	COMMTIMEOUTS timeouts{25, 0, 100, 0, 300};
	if (!SetCommState(serial.handle, &mode) || !SetCommTimeouts(serial.handle, &timeouts))
		throw std::runtime_error("Falha ao configurar a porta COM.");
	PurgeComm(serial.handle, PURGE_RXCLEAR);
	const std::wstring hex = argv[4];
	std::vector<unsigned char> packet;
	for (size_t i = 0; i < hex.size(); i += 2)
		packet.push_back(static_cast<unsigned char>(std::stoul(hex.substr(i, 2), nullptr, 16)));
	DWORD written;
	if (!WriteFile(serial.handle, packet.data(), static_cast<DWORD>(packet.size()), &written, nullptr) || written != packet.size())
		throw std::runtime_error("Falha ao enviar VISCA serial.");
	bool inquiry = std::wstring(argv[5]) == L"1";
	const auto end = GetTickCount64() + 1200;
	std::vector<unsigned char> frame;
	while (GetTickCount64() < end) {
		unsigned char byte;
		DWORD received;
		if (!ReadFile(serial.handle, &byte, 1, &received, nullptr))
			throw std::runtime_error("Falha ao ler a porta COM.");
		if (!received) continue;
		frame.push_back(byte);
		if (byte != 0xff && frame.size() < 64) continue;
		if (frame.size() >= 3 && byte == 0xff) {
			int type = frame[1] & 0xf0;
			if (type == 0x60 || type == 0x50 || (type == 0x40 && !inquiry)) {
				static constexpr char digits[] = "0123456789abcdef";
				for (auto value : frame) std::cout << digits[value >> 4] << digits[value & 15];
				return;
			}
		}
		frame.clear();
	}
	throw std::runtime_error("Sem resposta VISCA na porta COM.");
}
} // namespace

int wmain(int argc, wchar_t **argv)
{
	try {
		if (argc < 2) throw std::runtime_error("Operação ausente.");
		const std::wstring operation = argv[1];
		if (operation == L"ports" || operation == L"serial") serial(argc, argv);
		else uvc(argc, argv);
		return 0;
	} catch (const std::exception &error) {
		std::cerr << error.what();
		return 1;
	}
}
