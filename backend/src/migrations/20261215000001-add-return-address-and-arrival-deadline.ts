import { DataTypes, QueryInterface } from 'sequelize';

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const columns = await queryInterface.describeTable('sale_returns');
    if (!columns.returnAddress) {
      await queryInterface.addColumn('sale_returns', 'returnAddress', {
        type: DataTypes.ENUM('PUSAT', 'BSB'),
        allowNull: true,
      });
    }
    if (!columns.arrivalDeadlineAt) {
      await queryInterface.addColumn('sale_returns', 'arrivalDeadlineAt', {
        type: DataTypes.DATE,
        allowNull: true,
      });
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const columns = await queryInterface.describeTable('sale_returns');
    if (columns.arrivalDeadlineAt) {
      await queryInterface.removeColumn('sale_returns', 'arrivalDeadlineAt');
    }
    if (columns.returnAddress) {
      await queryInterface.removeColumn('sale_returns', 'returnAddress');
    }
  },
};
