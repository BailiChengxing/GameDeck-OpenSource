local exports = {
	name = "gamedeckio",
	version = "1.0.0",
	description = "GameDeck MAME input schema probe",
	license = "MIT",
	author = { name = "GameDeck" },
}

local output_path = os.getenv("GAMEDECK_IOPORT_OUTPUT") or
	"D:\\Work\\Electron\\GameDeck\\data\\mame-probe-test.json"

if not output_path or output_path == "" then
	emu.print_error("GameDeck input probe: GAMEDECK_IOPORT_OUTPUT is not set")
	return
end

local json = require("json")

local function capture()
local machine = manager.machine
local ioport = machine.ioport
local input = machine.input

local function sorted_pairs(source)
	local keys = {}
	for key in pairs(source) do
		keys[#keys + 1] = key
	end
	table.sort(keys, function(a, b)
		return tostring(a) < tostring(b)
	end)
	local index = 0
	return function()
		index = index + 1
		local key = keys[index]
		if key == nil then
			return nil
		end
		return key, source[key]
	end
end

local function safe(call, fallback)
	local ok, value = pcall(call)
	if ok then
		return value
	end
	return fallback
end

local ports = {}
for port_tag, port in sorted_pairs(ioport.ports) do
	local fields = {}
	for key, field in sorted_pairs(port.fields) do
		local type_token = safe(function()
			return ioport:input_type_to_token(field.type)
		end, "")
		local default_sequence = ""
		local sequence = safe(function()
			return manager.ui:get_general_input_setting(field.type)
		end, nil)
		if sequence then
			default_sequence = safe(function()
				return input:seq_to_tokens(sequence)
			end, "")
		end
		fields[#fields + 1] = {
			key = tostring(key),
			name = safe(function() return field.name end, ""),
			mask = safe(function() return field.mask end, 0),
			type = type_token,
			typeValue = safe(function() return field.type end, 0),
			player = safe(function() return field.player end, 0),
			typeClass = safe(function() return field.type_class end, ""),
			isAnalog = safe(function() return field.is_analog end, false),
			isToggle = safe(function() return field.is_toggle end, false),
			deviceTag = safe(function() return field.device.tag end, ""),
			deviceName = safe(function() return field.device.name end, ""),
			defaultSequence = default_sequence or "",
		}
	end
	if #fields > 0 then
		ports[#ports + 1] = {
			tag = tostring(port_tag),
			fields = fields,
		}
	end
end

local payload = {
	format = "gamedeck-mame-input-schema",
	version = 1,
	mameVersion = safe(function() return emu.version() end, ""),
	romset = safe(function() return emu.romname() end, ""),
	systemName = safe(function() return machine.system.name end, ""),
	systemDescription = safe(function() return machine.system.description end, ""),
	parent = safe(function() return machine.system.parent end, ""),
	sourceFile = safe(function() return machine.system.source_file end, ""),
	ports = ports,
}

local output = assert(io.open(output_path, "wb"))
output:write(json.stringify(payload, { indent = true, sort_keys = true }))
output:close()
machine:exit()
end

function exports.startplugin()
	local marker = io.open(output_path .. ".loaded", "wb")
	if marker then
		marker:write("loaded")
		marker:close()
	end
	emu.register_start(function()
		local ok, message = pcall(capture)
		if not ok then
			local output = io.open(output_path, "wb")
			if output then
				output:write(json.stringify({
					format = "gamedeck-mame-input-schema",
					version = 1,
					error = tostring(message),
				}, { indent = true }))
				output:close()
			end
			emu.print_error("GameDeck input probe failed: " .. tostring(message))
		end
	end)
end

return exports
