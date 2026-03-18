// Service field configurations for dynamic form generation
export const serviceFields = {
  "3d-printing": {
    name: "3D Printing Service",
    fields: [
      {
        name: "material",
        label: "Material Type",
        type: "select",
        required: true,
        options: ["PLA", "ABS", "PETG", "TPU"],
      },
      {
        name: "color",
        label: "Color",
        type: "color-buttons",
        required: true,
        options: ["Black", "White", "Red", "Blue", "Green", "Yellow", "Orange", "Purple", "Gray", "Pink"],
      },
      {
        name: "infill",
        label: "Infill Percentage",
        type: "select",
        required: true,
        options: ["10%", "20%", "30%", "40%", "50%", "60%", "100%"],
      },
      {
        name: "resolution",
        label: "Print Resolution",
        type: "select",
        required: true,
        options: ["Low (0.3mm)", "Standard (0.2mm)", "High (0.1mm)"],
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
  "cnc-machining": {
    name: "CNC Machining Service",
    fields: [
      {
        name: "material",
        label: "Material Type",
        type: "select",
        required: true,
        options: ["Plywood", "MDF", "Hardwood", "Softwood", "Acrylic", "Other"],
      },
      {
        name: "thickness",
        label: "Material Thickness",
        type: "text",
        required: true,
        placeholder: "e.g., 6mm, 12mm, 18mm",
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
  "laser-engraving": {
    name: "Laser Engraving Service",
    fields: [
      {
        name: "service_type",
        label: "Service Type",
        type: "select",
        required: true,
        options: ["Photo Engraving", "Laser Cutting"],
      },
      {
        name: "material",
        label: "Material Type",
        type: "select",
        required: true,
        options: ["Wood", "Acrylic", "Leather", "Other"],
      },
      {
        name: "details",
        label: "Project Details",
        type: "textarea",
        required: true,
        placeholder: "Please describe your project in detail...",
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
  "pcb-manufacturing": {
    name: "PCB Manufacturing & Design",
    note: "We currently offer single-layer PCB fabrication only.",
    fields: [
      {
        name: "board_dimensions",
        label: "Board Dimensions",
        type: "text",
        required: true,
        placeholder: "e.g., 50mm x 50mm",
      },
      {
        name: "solder_mask_color",
        label: "Solder Mask Color",
        type: "color-buttons",
        required: true,
        options: ["Green", "Red", "Blue", "Black", "White", "Yellow"],
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
  "cad-design": {
    name: "CAD Design Service",
    fields: [
      {
        name: "design_type",
        label: "Design Type",
        type: "select",
        required: true,
        options: ["3D Model", "2D Drawing", "Assembly", "Other"],
      },
      {
        name: "complexity_level",
        label: "Complexity Level",
        type: "select",
        required: true,
        options: ["Simple", "Moderate", "Complex", "Very Complex"],
      },
      {
        name: "file_format",
        label: "File Format Required",
        type: "select",
        required: true,
        options: ["STEP", "STL", "OBJ", "DWG", "DXF", "PDF", "Other"],
      },
      {
        name: "timeline",
        label: "Timeline",
        type: "select",
        required: true,
        options: ["1 week", "2 weeks", "1 month", "2+ months"],
      },
      {
        name: "revisions",
        label: "Revisions Included",
        type: "select",
        required: true,
        options: ["1", "2", "3", "Unlimited"],
      },
    ],
  },
  "prototyping": {
    name: "Prototyping Service",
    fields: [
      {
        name: "prototype_type",
        label: "Prototype Type",
        type: "select",
        required: true,
        options: ["3D Printed", "CNC Machined", "Laser Cut", "Hand Made", "Mixed"],
      },
      {
        name: "material",
        label: "Material",
        type: "text",
        required: true,
        placeholder: "Specify material requirements",
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
      {
        name: "timeline",
        label: "Timeline",
        type: "select",
        required: true,
        options: ["1 week", "2 weeks", "1 month", "2+ months"],
      },
      {
        name: "testing_requirements",
        label: "Testing Requirements",
        type: "textarea",
        required: false,
        placeholder: "Describe any testing or validation needed",
      },
    ],
  },
  "plasma-cutting": {
    name: "Plasma Cutting",
    fields: [
      {
        name: "material_type",
        label: "Material Type",
        type: "select",
        required: true,
        options: ["Steel", "Stainless Steel", "Aluminum", "Copper", "Brass", "Other"],
      },
      {
        name: "thickness",
        label: "Material Thickness (mm)",
        type: "number",
        required: true,
        min: 0.1,
        placeholder: "e.g., 3, 5, 10",
      },
      {
        name: "dimensions",
        label: "Dimensions (Length x Width in mm)",
        type: "text",
        required: true,
        placeholder: "e.g., 500x300",
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
    optionalServices: {
      "powder-coating": {
        name: "Powder Coating",
        fields: [
          {
            name: "coating_color",
            label: "Coating Color",
            type: "color-buttons",
            required: true,
            options: ["Black", "White", "Red", "Blue", "Green", "Yellow", "Orange", "Gray", "Silver", "Gold"],
          },
        ],
      },
      "sheet-metal-bending": {
        name: "Sheet Metal Bending",
        simple: true,
        description: "We will contact you for bending details after reviewing the order.",
      },
    },
  },
  "fiber-plasma-cutting": {
    name: "Fiber Plasma Cutting",
    fields: [
      {
        name: "material_type",
        label: "Material Type",
        type: "select",
        required: true,
        options: ["Steel", "Stainless Steel", "Aluminum", "Copper", "Brass", "Other"],
      },
      {
        name: "thickness",
        label: "Material Thickness (mm)",
        type: "number",
        required: true,
        min: 0.1,
      },
      {
        name: "dimensions",
        label: "Dimensions (Length x Width in mm)",
        type: "text",
        required: true,
      },
      {
        name: "quantity",
        label: "Quantity",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
};

// Get fields for a specific service
export function getServiceFields(serviceType) {
  return serviceFields[serviceType] || null;
}

// Get all service types
export function getAllServiceTypes() {
  return Object.keys(serviceFields);
}

